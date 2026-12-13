import type { Metadata } from 'next';
import { Noto_Sans_TC, Noto_Serif_TC, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const notoSans = Noto_Sans_TC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const notoSerif = Noto_Serif_TC({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-serif',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: '股癌研究筆記 | Gooaye 頻道個股基本面與觀點追蹤',
  description:
    '自動整理 YouTube《股癌 Gooaye》頻道各集提及的基本面優質標的、個股觀點演變時間軸與每日節目筆記。',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant" className={`${notoSans.variable} ${notoSerif.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#F8F6F1] text-[#171614] antialiased selection:bg-[#1C2B3A] selection:text-[#F8F6F1]">
        {children}
      </body>
    </html>
  );
}
