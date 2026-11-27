import { Component } from 'react'

// Catches render errors anywhere below it so a single broken widget
// shows a friendly Uzbek message instead of a blank white screen.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error('UI xatosi:', error, info?.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleHome = () => {
    window.location.href = '/'
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 max-w-sm w-full text-center">
          <div className="text-4xl mb-3">😕</div>
          <h1 className="text-lg font-semibold text-gray-800">Sahifani ko'rsatib bo'lmadi</h1>
          <p className="text-sm text-gray-500 mt-2">
            Kutilmagan xatolik yuz berdi. Sahifani qayta yuklang — ma'lumotlaringiz saqlangan.
          </p>
          <button
            onClick={this.handleReload}
            className="mt-5 w-full bg-primary-500 hover:bg-primary-600 text-white py-3 rounded-xl font-semibold transition"
          >
            Qayta yuklash
          </button>
          <button
            onClick={this.handleHome}
            className="mt-2 w-full text-sm text-gray-500 hover:text-gray-700 py-2"
          >
            Bosh sahifaga qaytish
          </button>
        </div>
      </div>
    )
  }
}
