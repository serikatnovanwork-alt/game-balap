/*
 * Apex Horizon — Portable Desktop Launcher (Windows x64)
 * =====================================================
 * Satu file .exe yang berisi SELURUH game (arsip APEXPKG yang di-append ke
 * eksekusi ini oleh tools/build-portable.mjs).
 *
 * Alur kerja:
 *   1. Baca arsip dari badan exe sendiri (GetModuleFileNameW).
 *   2. Jalankan server HTTP statis di 127.0.0.1:<port acak>.
 *   3. Buka game di jendela aplikasi (msedge --app, fallback chrome --app,
 *      fallback browser default).
 *   4. Ikon tray di system tray: Buka / Keluar. Keluar otomatis setelah
 *      45 menit tanpa permintaan HTTP.
 *
 * Dibangun dengan Zig (zig cc -target x86_64-windows-gnu) — tanpa dependensi.
 */

#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")

#define APP_NAME L"Apex Horizon"
#define WM_TRAYICON (WM_APP + 1)
#define ID_TRAY_OPEN 1001
#define ID_TRAY_EXIT 1002
#define TIMER_IDLE 2000

#define MAX_FILES 4096
#define REQ_BUF_SIZE 16384
#define SEND_CHUNK 65536

/* ─────────────────────────── Format arsip APEXPKG ───────────────────────────
 * [blok data file][tabel file][footer 32 byte]
 * Entri tabel: u32 pathLen | path utf8 | u64 offset (dari dataStart) | u64 size
 * Footer: magic "APEXPKG1" | u64 dataStart | u64 tableOffset | u64 count
 */
typedef struct {
  char path[512];   /* path relatif dengan awalan '/' */
  unsigned long long offset;
  unsigned long long size;
} PkgEntry;

static PkgEntry g_files[MAX_FILES];
static int g_fileCount = 0;
static unsigned long long g_dataStart = 0;
static unsigned char *g_data = NULL; /* SELURUH blob aset di memori — bebas race I/O */
static unsigned long long g_dataSize = 0;
static HANDLE g_mutex = NULL;
static NOTIFYICONDATAW g_tray;
static HWND g_msgWnd = NULL;

static volatile unsigned long long g_lastRequestMs = 0;
static volatile int g_anyRequest = 0;
static wchar_t g_appUrl[256];

/* ───────────────────────────── Utilitas kecil ───────────────────────────── */

static int endsWithI(const char *s, const char *suffix) {
  size_t ls = strlen(s), lf = strlen(suffix);
  if (lf > ls) return 0;
  return _stricmp(s + ls - lf, suffix) == 0;
}

static const char *mimeFor(const char *path) {
  if (endsWithI(path, ".html")) return "text/html; charset=utf-8";
  if (endsWithI(path, ".js") || endsWithI(path, ".mjs")) return "text/javascript; charset=utf-8";
  if (endsWithI(path, ".css")) return "text/css; charset=utf-8";
  if (endsWithI(path, ".json")) return "application/json; charset=utf-8";
  if (endsWithI(path, ".wasm")) return "application/wasm";
  if (endsWithI(path, ".glb") || endsWithI(path, ".gltf")) return "model/gltf-binary";
  if (endsWithI(path, ".png")) return "image/png";
  if (endsWithI(path, ".jpg") || endsWithI(path, ".jpeg")) return "image/jpeg";
  if (endsWithI(path, ".webp")) return "image/webp";
  if (endsWithI(path, ".gif")) return "image/gif";
  if (endsWithI(path, ".svg")) return "image/svg+xml";
  if (endsWithI(path, ".ico")) return "image/x-icon";
  if (endsWithI(path, ".txt") || endsWithI(path, ".md")) return "text/plain; charset=utf-8";
  if (endsWithI(path, ".woff2")) return "font/woff2";
  if (endsWithI(path, ".woff")) return "font/woff";
  if (endsWithI(path, ".ttf")) return "font/ttf";
  if (endsWithI(path, ".mp3")) return "audio/mpeg";
  if (endsWithI(path, ".wav")) return "audio/wav";
  if (endsWithI(path, ".ogg")) return "audio/ogg";
  return "application/octet-stream";
}

/* URL-decode %XX in-place; kembalikan panjang baru. */
static size_t urlDecode(char *s) {
  size_t r = 0, w = 0;
  while (s[r]) {
    if (s[r] == '%' && s[r + 1] && s[r + 2]) {
      char hex[3] = { s[r + 1], s[r + 2], 0 };
      s[w++] = (char)strtol(hex, NULL, 16);
      r += 3;
    } else {
      s[w++] = s[r++];
    }
  }
  s[w] = 0;
  return w;
}

/* Baca seluruh arsip dari badan exe sendiri ke MEMORI.
 * Desain (arsitektur): semua permintaan HTTP dilayani dari buffer immutable
 * hasil satu kali baca saat startup — TIDAK ADA handle file yang dibagikan
 * antar thread, sehingga tidak ada lagi race pointer-posisi-file yang dulu
 * mengacak byte GLB saat browser memuat aset secara paralel. */
static int loadPackage(void) {
  wchar_t exePath[MAX_PATH];
  GetModuleFileNameW(NULL, exePath, MAX_PATH);
  HANDLE exeFile = CreateFileW(exePath, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL);
  if (exeFile == INVALID_HANDLE_VALUE) return 0;

  LARGE_INTEGER fsize;
  if (!GetFileSizeEx(exeFile, &fsize) || fsize.QuadPart < 64) { CloseHandle(exeFile); return 0; }

  /* Footer 32 byte di akhir file */
  unsigned char footer[32];
  LARGE_INTEGER off;
  off.QuadPart = fsize.QuadPart - 32;
  SetFilePointerEx(exeFile, off, NULL, FILE_BEGIN);
  DWORD got = 0;
  if (!ReadFile(exeFile, footer, 32, &got, NULL) || got != 32) { CloseHandle(exeFile); return 0; }
  if (memcmp(footer, "APEXPKG1", 8) != 0) { CloseHandle(exeFile); return 0; }

  unsigned long long tableOffset, count;
  memcpy(&g_dataStart, footer + 8, 8);
  memcpy(&tableOffset, footer + 16, 8);
  memcpy(&count, footer + 24, 8);
  if (count == 0 || count > MAX_FILES) { CloseHandle(exeFile); return 0; }

  /* Baca tabel entri (sekali, single-threaded) */
  off.QuadPart = (LONGLONG)tableOffset;
  SetFilePointerEx(exeFile, off, NULL, FILE_BEGIN);

  for (unsigned long long i = 0; i < count; i++) {
    unsigned int pathLen = 0;
    if (!ReadFile(exeFile, &pathLen, 4, &got, NULL) || got != 4 || pathLen >= 512) { CloseHandle(exeFile); return 0; }
    char path[512];
    if (!ReadFile(exeFile, path, pathLen, &got, NULL) || got != pathLen) { CloseHandle(exeFile); return 0; }
    path[pathLen] = 0;
    unsigned long long foff, fsz;
    if (!ReadFile(exeFile, &foff, 8, &got, NULL) || got != 8) { CloseHandle(exeFile); return 0; }
    if (!ReadFile(exeFile, &fsz, 8, &got, NULL) || got != 8) { CloseHandle(exeFile); return 0; }
    strncpy(g_files[g_fileCount].path, path, 511);
    g_files[g_fileCount].path[511] = 0;
    g_files[g_fileCount].offset = foff;
    g_files[g_fileCount].size = fsz;
    g_fileCount++;
  }

  /* Muat seluruh region blob ke memori, lalu tutup file — aman untuk thread. */
  g_dataSize = tableOffset - g_dataStart;
  if (g_dataSize == 0 || g_dataSize > (unsigned long long)fsize.QuadPart) { CloseHandle(exeFile); return 0; }
  g_data = (unsigned char *)malloc((size_t)g_dataSize);
  if (!g_data) { CloseHandle(exeFile); return 0; }
  off.QuadPart = (LONGLONG)g_dataStart;
  SetFilePointerEx(exeFile, off, NULL, FILE_BEGIN);
  unsigned long long remaining = g_dataSize;
  unsigned char *cursor = g_data;
  while (remaining > 0) {
    DWORD want = (DWORD)(remaining > 0x40000000ULL ? 0x40000000ULL : remaining);
    DWORD rd = 0;
    if (!ReadFile(exeFile, cursor, want, &rd, NULL) || rd == 0) { free(g_data); g_data = NULL; CloseHandle(exeFile); return 0; }
    cursor += rd;
    remaining -= rd;
  }
  CloseHandle(exeFile);
  return g_fileCount > 0;
}

static const PkgEntry *findFile(const char *path) {
  for (int i = 0; i < g_fileCount; i++) {
    if (_stricmp(g_files[i].path, path) == 0) return &g_files[i];
  }
  return NULL;
}

/* ─────────────────────────── Server HTTP statis ─────────────────────────── */

typedef struct {
  SOCKET sock;
} ConnArg;

static void sendAll(SOCKET s, const char *buf, int len) {
  int sent = 0;
  while (sent < len) {
    int n = send(s, buf + sent, len - sent, 0);
    if (n <= 0) return;
    sent += n;
  }
}

static void sendResponse(SOCKET s, const char *path, int isHead) {
  const PkgEntry *f = findFile(path);
  if (!f) {
    /* SPA fallback: selain file aset, kembalikan index.html */
    f = findFile("/index.html");
    if (!f) {
      const char *nf = "HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found";
      sendAll(s, nf, (int)strlen(nf));
      return;
    }
  }

  char header[512];
  int isHtml = endsWithI(path, ".html") || strcmp(path, "/index.html") == 0;
  int hlen = snprintf(header, sizeof(header),
    "HTTP/1.1 200 OK\r\nContent-Type: %s\r\nContent-Length: %llu\r\n"
    "Connection: close\r\nCache-Control: %s\r\n\r\n",
    mimeFor(f->path), f->size,
    isHtml ? "no-cache" : "public, max-age=31536000");
  sendAll(s, header, hlen);
  if (isHead) return;

  /* Kirim isi file dari salinan memori (immutable, bebas race antar thread) */
  if (f->offset + f->size > g_dataSize) {
    const char *bad = "HTTP/1.1 500 Internal Server Error\r\nContent-Length: 5\r\nConnection: close\r\n\r\nError";
    sendAll(s, bad, (int)strlen(bad));
    return;
  }
  const unsigned char *src = g_data + f->offset;
  unsigned long long remaining = f->size;
  const unsigned long long CHUNK = SEND_CHUNK;
  while (remaining > 0) {
    int want = (int)(remaining > CHUNK ? CHUNK : remaining);
    sendAll(s, (const char *)src, want);
    src += want;
    remaining -= (unsigned long long)want;
  }
}

static DWORD WINAPI connThread(LPVOID arg) {
  ConnArg *ca = (ConnArg *)arg;
  SOCKET s = ca->sock;
  free(ca);

  char *buf = (char *)malloc(REQ_BUF_SIZE);
  if (!buf) { closesocket(s); return 0; }

  int total = 0;
  int n;
  /* Baca sampai akhir header request (cukup baris pertama untuk GET) */
  while (total < REQ_BUF_SIZE - 1) {
    n = recv(s, buf + total, REQ_BUF_SIZE - 1 - total, 0);
    if (n <= 0) break;
    total += n;
    buf[total] = 0;
    if (strstr(buf, "\r\n")) break;
  }

  char method[8] = {0};
  char path[1024] = {0};
  if (total > 0 && sscanf(buf, "%7s %1023s", method, path) == 2) {
    g_lastRequestMs = GetTickCount64();
    g_anyRequest = 1;

    int isHead = _stricmp(method, "HEAD") == 0;
    int isGet = _stricmp(method, "GET") == 0;
    if (isGet || isHead) {
      /* buang query string */
      char *q = strchr(path, '?');
      if (q) *q = 0;
      urlDecode(path);
      /* tolak traversal */
      if (strstr(path, "..") || strchr(path, '\\')) {
        const char *bad = "HTTP/1.1 400 Bad Request\r\nContent-Length: 4\r\nConnection: close\r\n\r\nBad";
        sendAll(s, bad, (int)strlen(bad));
      } else {
        if (strcmp(path, "/") == 0) strcpy(path, "/index.html");
        sendResponse(s, path, isHead);
      }
    }
  }

  free(buf);
  shutdown(s, SD_BOTH);
  closesocket(s);
  return 0;
}

static DWORD WINAPI serverThread(LPVOID param) {
  int port = *(int *)param;
  SOCKET listener = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (listener == INVALID_SOCKET) return 1;

  struct sockaddr_in addr;
  memset(&addr, 0, sizeof(addr));
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK); /* hanya 127.0.0.1 */
  addr.sin_port = htons((unsigned short)port);
  if (bind(listener, (struct sockaddr *)&addr, sizeof(addr)) == SOCKET_ERROR) {
    closesocket(listener);
    return 1;
  }
  listen(listener, 32);

  for (;;) {
    struct sockaddr_in cli;
    int clen = sizeof(cli);
    SOCKET s = accept(listener, (struct sockaddr *)&cli, &clen);
    if (s == INVALID_SOCKET) break;
    ConnArg *ca = (ConnArg *)malloc(sizeof(ConnArg));
    if (!ca) { closesocket(s); continue; }
    ca->sock = s;
    HANDLE th = CreateThread(NULL, 0, connThread, ca, 0, NULL);
    if (th) CloseHandle(th);
    else { closesocket(s); free(ca); }
  }
  closesocket(listener);
  return 0;
}

/* ──────────────────────────── Peluncur browser ──────────────────────────── */

static void openGameWindow(void) {
  /* 1) msedge --app (jendela aplikasi, tanpa tab/URL bar)
     2) chrome --app
     3) browser default */
  SHELLEXECUTEINFOW sei;
  memset(&sei, 0, sizeof(sei));
  sei.cbSize = sizeof(sei);
  sei.fMask = SEE_MASK_FLAG_NO_UI;
  sei.lpVerb = L"open";
  sei.lpFile = L"msedge.exe";
  sei.lpParameters = g_appUrl;
  sei.nShow = SW_SHOWNORMAL;
  if (ShellExecuteExW(&sei)) return;

  sei.lpFile = L"chrome.exe";
  if (ShellExecuteExW(&sei)) return;

  sei.lpFile = g_appUrl;
  sei.lpParameters = NULL;
  ShellExecuteExW(&sei);
}

/* ──────────────────────────── Ikon system tray ──────────────────────────── */

static void trayAdd(HWND wnd) {
  memset(&g_tray, 0, sizeof(g_tray));
  g_tray.cbSize = sizeof(g_tray);
  g_tray.hWnd = wnd;
  g_tray.uID = 1;
  g_tray.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
  g_tray.uCallbackMessage = WM_TRAYICON;
  g_tray.hIcon = LoadIconW(NULL, IDI_APPLICATION);
  wcscpy(g_tray.szTip, L"Apex Horizon — klik kanan untuk menu");
  Shell_NotifyIconW(NIM_ADD, &g_tray);
}

static void trayMenu(HWND wnd) {
  POINT pt;
  GetCursorPos(&pt);
  HMENU menu = CreatePopupMenu();
  AppendMenuW(menu, MF_STRING, ID_TRAY_OPEN, L"Buka Game");
  AppendMenuW(menu, MF_SEPARATOR, 0, NULL);
  AppendMenuW(menu, MF_STRING, ID_TRAY_EXIT, L"Keluar");
  SetForegroundWindow(wnd);
  TrackPopupMenu(menu, TPM_RIGHTBUTTON, pt.x, pt.y, 0, wnd, NULL);
  DestroyMenu(menu);
}

static LRESULT CALLBACK wndProc(HWND wnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  if (msg == WM_TRAYICON) {
    if (LOWORD(lParam) == WM_LBUTTONDBLCLK || LOWORD(lParam) == WM_LBUTTONUP) {
      openGameWindow();
    } else if (LOWORD(lParam) == WM_RBUTTONUP || LOWORD(lParam) == WM_CONTEXTMENU) {
      trayMenu(wnd);
    }
    return 0;
  }
  if (msg == WM_COMMAND) {
    if (LOWORD(wParam) == ID_TRAY_OPEN) openGameWindow();
    if (LOWORD(wParam) == ID_TRAY_EXIT) PostQuitMessage(0);
    return 0;
  }
  if (msg == WM_TIMER && wParam == TIMER_IDLE) {
    unsigned long long now = GetTickCount64();
    /* Tidak pernah terbuka dalam 3 menit, atau 45 menit tanpa aktivitas */
    if ((!g_anyRequest && now > 180000ULL) ||
        (g_anyRequest && now - g_lastRequestMs > 45ULL * 60ULL * 1000ULL)) {
      PostQuitMessage(0);
    }
    return 0;
  }
  return DefWindowProcW(wnd, msg, wParam, lParam);
}

/* ────────────────────────────────── Utama ────────────────────────────────── */

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE prev, PWSTR cmdLine, int showCmd) {
  (void)inst; (void)prev; (void)cmdLine; (void)showCmd;

  /* Single instance */
  g_mutex = CreateMutexW(NULL, TRUE, L"ApexHorizonPortableSingleton");
  if (g_mutex && GetLastError() == ERROR_ALREADY_EXISTS) {
    /* Sudah berjalan — buka jendela game saja lalu keluar */
    openGameWindow();
    return 0;
  }

  if (!loadPackage()) {
    MessageBoxW(NULL, L"Arsip game gagal dibaca dari file exe ini.\nPastikan file tidak dipotong saat mengunduh.",
                APP_NAME, MB_ICONERROR);
    return 1;
  }

  /* Server HTTP */
  WSADATA wsa;
  if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) return 1;

  int port = 0;
  {
    /* pilih port bebas */
    SOCKET probe = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    struct sockaddr_in a;
    memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    a.sin_port = 0;
    bind(probe, (struct sockaddr *)&a, sizeof(a));
    int alen = sizeof(a);
    getsockname(probe, (struct sockaddr *)&a, &alen);
    port = ntohs(a.sin_port);
    closesocket(probe);
  }

  HANDLE srv = CreateThread(NULL, 0, serverThread, &port, 0, NULL);
  if (!srv) return 1;

  /* Beri server waktu ~300ms siap */
  Sleep(300);

  swprintf(g_appUrl, 256, L"--app=http://127.0.0.1:%d/ --window-size=1600,900", port);

  /* Jendela pesan tersembunyi untuk tray + timer */
  WNDCLASSW wc;
  memset(&wc, 0, sizeof(wc));
  wc.lpfnWndProc = wndProc;
  wc.hInstance = inst;
  wc.lpszClassName = L"ApexHorizonMsgWnd";
  RegisterClassW(&wc);
  g_msgWnd = CreateWindowExW(0, L"ApexHorizonMsgWnd", APP_NAME, 0, 0, 0, 1, 1,
                             HWND_MESSAGE, NULL, inst, NULL);

  trayAdd(g_msgWnd);
  SetTimer(g_msgWnd, TIMER_IDLE, 2000, NULL);
  openGameWindow();

  /* Message loop */
  MSG msg;
  while (GetMessageW(&msg, NULL, 0, 0) > 0) {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }

  Shell_NotifyIconW(NIM_DELETE, &g_tray);
  KillTimer(g_msgWnd, TIMER_IDLE);
  WSACleanup();
  free(g_data);
  g_data = NULL;
  if (g_mutex) CloseHandle(g_mutex);
  return 0;
}
