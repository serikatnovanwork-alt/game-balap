import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Apex Horizon runtime error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0b0d12] px-6 text-center text-white">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Apex Horizon gagal dimuat
          </h1>
          <p className="mt-3 max-w-md text-sm text-zinc-300">
            Terjadi kendala saat menyiapkan tampilan 3D WebGL. Pastikan akselerasi grafis browser
            aktif lalu muat ulang halaman.
          </p>
          <p className="mt-2 max-w-lg rounded border border-white/10 bg-white/5 px-3 py-2 font-mono text-xs text-red-300">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-6 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            Muat Ulang
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
