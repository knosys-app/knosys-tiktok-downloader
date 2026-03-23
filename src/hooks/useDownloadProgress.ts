import type { DownloadProgress } from '../types'

type React = typeof import('react')

export function createUseDownloadProgress(React: React) {
  const { useState, useEffect } = React

  return function useDownloadProgress() {
    const [progress, setProgress] = useState<DownloadProgress | null>(null)

    useEffect(() => {
      if (!window.electronAPI?.onTiktokDownloadProgress) return

      const removeListener = window.electronAPI.onTiktokDownloadProgress((progressData) => {
        setProgress(progressData as DownloadProgress)

        if (progressData.status === 'completed' || progressData.status === 'error' || progressData.status === 'cancelled') {
          // Clear progress after a short delay
          setTimeout(() => setProgress(null), 2000)
        }
      })

      return () => {
        if (removeListener) removeListener()
      }
    }, [])

    return { progress, clearProgress: () => setProgress(null) }
  }
}
