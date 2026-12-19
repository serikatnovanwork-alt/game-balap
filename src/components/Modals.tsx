import { Home, Play, RotateCcw, Trophy } from 'lucide-react';
import type { RaceStanding } from '../game/types';
import { formatRaceTime } from './RaceHUD';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

export function PauseModal({ onResume, onRestart, onMainMenu }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0e131f] p-6 text-white shadow-2xl"
      >
        <h2 id="pause-title" className="mb-1 font-display text-3xl font-bold tracking-wide text-white">
          JEDA BALAPAN
        </h2>
        <p className="mb-6 text-sm text-slate-400">Simulasi dihentikan sementara.</p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 font-display text-sm font-bold tracking-wider text-slate-950 transition-colors hover:bg-amber-400"
          >
            <Play className="h-4 w-4 fill-current" />
            Lanjutkan
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/8 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/14"
          >
            <RotateCcw className="h-4 w-4" />
            Ulangi Balapan
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="flex items-center justify-center gap-2 rounded-lg border border-white/10 px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/8 hover:text-white"
          >
            <Home className="h-4 w-4" />
            Menu Utama
          </button>
        </div>
      </div>
    </div>
  );
}

interface FinishModalProps {
  standings: RaceStanding[];
  playerRaceTimeMs: number;
  playerBestLapMs: number | null;
  onRestart: () => void;
  onMainMenu: () => void;
}

export function FinishModal({
  standings,
  playerRaceTimeMs,
  playerBestLapMs,
  onRestart,
  onMainMenu,
}: FinishModalProps) {
  const playerRow = standings.find((s) => s.isPlayer);
  const pos = playerRow?.position ?? 1;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="finish-title"
        className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#0d121d] p-6 text-white shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <h2 id="finish-title" className="font-display text-3xl font-bold leading-tight text-white">
                {pos === 1 ? 'JUARA 1!' : `FINIS POSISI ${pos}`}
              </h2>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-300 font-telemetry">
                <span>Total {formatRaceTime(playerRaceTimeMs)}</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">Best {formatRaceTime(playerBestLapMs)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Standings Table */}
        <div className="mb-6 overflow-hidden rounded-xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/6 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Pos</th>
                <th className="px-3 py-2.5">Pembalap</th>
                <th className="px-3 py-2.5 text-right">Total Waktu</th>
                <th className="px-3 py-2.5 text-right">Best Lap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {standings.map((row) => (
                <tr
                  key={row.id}
                  className={row.isPlayer ? 'bg-amber-500/14 font-semibold text-white' : 'text-slate-200'}
                >
                  <td className="px-3 py-2.5 font-display text-base font-bold tabular-nums">{row.position}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 rounded-sm"
                        style={{ backgroundColor: row.color }}
                      />
                      <span>{row.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-telemetry text-xs">
                    {row.finished && row.totalTimeMs !== null ? formatRaceTime(row.totalTimeMs) : `Lap ${row.lap}`}
                  </td>
                  <td className="px-3 py-2.5 text-right font-telemetry text-xs text-amber-300">
                    {formatRaceTime(row.bestLapMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-3 font-display text-sm font-bold tracking-wider text-white transition-colors hover:bg-red-500"
          >
            <RotateCcw className="h-4 w-4" />
            Balap Lagi
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/8 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/14"
          >
            <Home className="h-4 w-4" />
            Menu Utama
          </button>
        </div>
      </div>
    </div>
  );
}
