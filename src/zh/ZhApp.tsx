import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import ZhShell from './ZhShell';

const ZhHomePage = lazy(() => import('./pages/ZhHomePage'));
const ZhServicePage = lazy(() => import('./pages/ZhServicePage'));
const ZhChatPage = lazy(() => import('./pages/ZhChatPage'));
const ZhDeepReportLandingPage = lazy(() => import('../pages/ZhDeepReportLandingPage'));
const ZhTermsPage = lazy(() => import('./pages/ZhLegalPage').then(m => ({ default: m.ZhTermsPage })));
const ZhPrivacyPage = lazy(() => import('./pages/ZhLegalPage').then(m => ({ default: m.ZhPrivacyPage })));
const ZhPaymentSuccess = lazy(() => import('./pages/ZhPaymentResult').then(m => ({ default: m.ZhPaymentSuccess })));
const ZhPaymentFail = lazy(() => import('./pages/ZhPaymentResult').then(m => ({ default: m.ZhPaymentFail })));

/** 중국어 서비스 전체 라우트 (/zh/*, zh.·tw.·global. 서브도메인) */
const ZhApp: React.FC = () => (
  <ZhShell>
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-violet-600 animate-spin" />
        </div>
      }
    >
      <Routes>
        <Route path="/zh" element={<ZhHomePage />} />
        <Route path="/zh/s/:key" element={<ZhServicePage />} />
        <Route path="/zh/chat" element={<ZhChatPage />} />
        <Route path="/zh/premium" element={<ZhDeepReportLandingPage />} />
        <Route path="/zh/terms" element={<ZhTermsPage />} />
        <Route path="/zh/privacy" element={<ZhPrivacyPage />} />
        <Route path="/zh/payment/success" element={<ZhPaymentSuccess />} />
        <Route path="/zh/payment/fail" element={<ZhPaymentFail />} />
        {/* 서브도메인에서 결제 기본 경로로 돌아온 경우도 중국어 화면으로 처리 */}
        <Route path="/payment/success" element={<ZhPaymentSuccess />} />
        <Route path="/payment/fail" element={<ZhPaymentFail />} />
        <Route path="/terms" element={<ZhTermsPage />} />
        <Route path="/privacy" element={<ZhPrivacyPage />} />
        <Route path="*" element={<Navigate to="/zh" replace />} />
      </Routes>
    </Suspense>
  </ZhShell>
);

export default ZhApp;
