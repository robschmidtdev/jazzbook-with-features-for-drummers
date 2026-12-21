import { Component, type ReactNode } from 'react'

/** Keeps a tool that fails to load or crashes from taking the whole app down with it. */
export class ToolBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <p role="alert">
        This tool could not open. Check your connection, then <button className="link" onClick={() => location.reload()}>reload Jazzbook</button>.
      </p>
    )
  }
}
