import { Component, type ReactNode } from 'react'

/** Last resort, so that a fault never leaves an empty window. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error?: string }> {
  override state: { error?: string } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error: String(error) }
  }

  override render() {
    if (this.state.error === undefined) return this.props.children
    return (
      <main className="open">
        <div className="alert" role="alert">
          <strong>Something went wrong, and this screen can’t be shown.</strong>
          <p>Your box settings are saved. Start again and reopen your song.</p>
          <details>
            <summary>Technical details</summary>
            <p>{this.state.error}</p>
          </details>
        </div>
        <p />
        <button type="button" className="primary large" onClick={() => location.reload()} autoFocus>
          Start again
        </button>
      </main>
    )
  }
}
