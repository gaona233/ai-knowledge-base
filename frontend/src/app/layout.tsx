import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'AI知识库',
  description: '企业级AI知识库系统',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
