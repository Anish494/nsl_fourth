import { Component } from 'react';
import { ServerErrorView } from '../pages/ServerError.jsx';

// Catches render errors anywhere below it and shows the 500 screen instead of a blank page
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('UI error', error, info.componentStack); }
  render() {
    if (this.state.error) return <ServerErrorView onReload={() => window.location.reload()} />;
    return this.props.children;
  }
}
