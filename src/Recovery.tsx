import { Component, type ReactNode } from 'react'
export class Recovery extends Component<{ children: ReactNode }, { message: string }> {
  state = { message: '' }
  static getDerivedStateFromError(error: unknown) {
    return { message: String(error instanceof Error ? error.message : error) || 'Loading failed' }
  }
  render() {
    if (!this.state.message) return this.props.children
    const en = document.documentElement.lang === 'en'
    return (
      <main style={{ maxWidth: 600, marginTop: '12vh' }}>
        <img src="./waveboard.svg" width="42" alt="WaveBoard" />
        <h1>{en ? 'This workspace could not load' : '工作台加载中断'}</h1>
        <p>
          {en
            ? 'Reload to get the latest files. Browser storage has not been cleared.'
            : '重新加载可获取最新文件。浏览器里的本地存储会保留。'}
        </p>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{this.state.message}</pre>
        <button className="primary" onClick={() => location.reload()}>
          {en ? 'Reload' : '重新加载'}
        </button>{' '}
        <a href="./?view=projects">{en ? 'Projects' : '我的工程'}</a>
      </main>
    )
  }
}
