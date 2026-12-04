import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata:Metadata={
  title:'KeywordLab | 키워드 분석',
  description:'네이버 키워드 검색량과 블로그 콘텐츠를 분석하는 도구'
};
const adsenseClient = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;

export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="ko"><body>{children}
    {adsenseClient && <Script async id="adsense-loader" strategy="afterInteractive"
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseClient}`}
      crossOrigin="anonymous" />}
  </body></html>;
}
