import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: unknown): State {
    let readable = error instanceof Error ? error.message : String(error ?? '');
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล (${parsed.operationType ?? 'read'}): ${parsed.error}`;
      }
    } catch {
      // Non-JSON runtime error
    }
    return {
      hasError: true,
      message: readable || 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    };
  }

  public componentDidCatch(error: unknown): void {
    console.error('[App ErrorBoundary]', error);
  }

  private handleReloadFresh = (): void => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('_patch', String(Date.now()));
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  };

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          className="fixed inset-0 flex items-center justify-center bg-[#090b10] p-6 text-amber-100"
          style={{ backgroundColor: '#090b10', color: '#fef3c7' }}
        >
          <div className="knight-panel max-w-md rounded-2xl p-6 text-center">
            <h1 className="font-display text-xl font-bold text-amber-200">
              ไม่สามารถเตรียมระบบได้ชั่วคราว
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-amber-100/80">
              {this.state.message}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="knight-btn inline-flex items-center justify-center rounded-xl border border-amber-300/70 bg-gradient-to-b from-amber-500/80 to-amber-700/80 px-5 py-2.5 text-sm font-bold text-stone-950 whitespace-nowrap"
              >
                โหลดหน้าใหม่
              </button>
              <button
                type="button"
                onClick={this.handleReloadFresh}
                className="knight-btn inline-flex items-center justify-center rounded-xl border border-amber-200/40 bg-stone-800/90 px-4 py-2.5 text-sm font-semibold text-amber-100 whitespace-nowrap"
              >
                รีเฟรชไฟล์ล่าสุด
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
