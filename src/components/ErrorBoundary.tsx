import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    let friendly = 'حدث خطأ غير متوقع أثناء تحميل البيانات.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed?.error?.includes('Missing or insufficient permissions')) {
        friendly = `تعذر الوصول إلى البيانات (${parsed.path || 'Firestore'}). يرجى التحقق من صلاحيات الحساب أو تسجيل الدخول.`;
      } else if (parsed?.error) {
        friendly = parsed.error;
      }
    } catch {
      if (error.message) friendly = error.message;
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Portal ErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="page container">
          <div className="lookup-card">
            <div className="lookup-icon">
              <AlertTriangle size={26} />
            </div>
            <h2>تعذر إتمام العملية</h2>
            <p className="muted">{this.state.message}</p>
            <div style={{ marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.reload();
                }}
              >
                <RefreshCw size={16} />
                إعادة المحاولة
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
