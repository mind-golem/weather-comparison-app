import React from 'react';
import { AlertTriangle, RefreshCcw } from 'lucide-react';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error("Uncaught error:", error, errorInfo);
        // Here you would log to a service like Sentry
    }

    handleReload = () => {
        window.location.reload();
    };

    render() {
        if (this.state.hasError) {
            return (
                <div style={{
                    height: '100vh',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#0f172a',
                    color: 'white',
                    padding: '20px',
                    textAlign: 'center'
                }}>
                    <div style={{
                        background: 'rgba(255, 82, 82, 0.1)',
                        padding: '20px',
                        borderRadius: '50%',
                        marginBottom: '20px'
                    }}>
                        <AlertTriangle size={48} color="#ff5252" />
                    </div>
                    <h2 style={{ marginBottom: '10px' }}>앗! 문제가 발생했어요.</h2>
                    <p style={{ opacity: 0.7, marginBottom: '30px', maxWidth: '300px' }}>
                        일시적인 오류일 수 있습니다.<br />잠시 후 다시 시도해 주세요.
                    </p>
                    <button
                        onClick={this.handleReload}
                        style={{
                            padding: '12px 24px',
                            borderRadius: '12px',
                            border: 'none',
                            background: '#4facfe',
                            color: 'white',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                        }}
                    >
                        <RefreshCcw size={18} />
                        다시 불러오기
                    </button>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
