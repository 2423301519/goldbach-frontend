import { Component } from 'react'
import { Failure } from './Common'

// Use a fragment on the happy path so the page's CSS grid and anchors stay intact.
export class ModuleBoundary extends Component {
  state = { failed: false, version: null }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps({ version }, state) {
    return state.version === version ? null : { failed: false, version }
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { id, retry, label } = this.props
    const refetch = async () => {
      if (retry) await retry()
      this.setState({ failed: false })
    }
    return (
      <section id={id}>
        <Failure text={label} query={{ refetch }} />
      </section>
    )
  }
}
