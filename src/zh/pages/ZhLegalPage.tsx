import React, { useEffect } from 'react';
import ZhLayout from '../components/ZhLayout';
import { useZhTitle } from '../ZhShell';

/**
 * 중국어 이용약관 / 개인정보처리방침 (번체 작성 → 간체 모드에서 자동 변환).
 * 한국어 원문(/terms, /privacy)의 요약 번역이며, 해석이 다를 경우 한국어 원문이 우선한다.
 */

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2">
    <h2 className="text-base font-black text-slate-900">{title}</h2>
    <div className="space-y-2 text-sm text-slate-600 leading-relaxed">{children}</div>
  </section>
);

const BUSINESS = (
  <p className="text-xs text-slate-500">
    經營者：스즈니 (SZUNI) ｜ 代表：이승준 ｜ 韓國營業登記號：364-45-01374 ｜
    地址：韓國首爾特別市東大門區忘憂路 109, 207 號 ｜ 客服電話：+82-70-8095-3075
  </p>
);

const PRECEDENCE = (
  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-3">
    本頁為韓文原文之中文摘要譯本。如中文譯本與韓文原文（<a href="/terms" className="underline">이용약관</a> ·{' '}
    <a href="/privacy" className="underline">개인정보처리방침</a>）有任何不一致，以韓文原文為準。
  </p>
);

export const ZhTermsPage: React.FC = () => {
  useZhTitle('服務條款 · MBTIJU');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <ZhLayout>
      <div className="max-w-3xl mx-auto px-5 py-10 space-y-8">
        <h1 className="text-2xl font-black text-slate-950">MBTIJU 服務條款（中文版）</h1>
        {PRECEDENCE}
        <Section title="一、服務性質">
          <p>MBTIJU 以韓國萬歲曆（八字）計算、MBTI 性格模型與 AI 文字生成，提供運勢、八字、紫微斗數、塔羅、合盤等內容。所有結果皆屬<strong>娛樂與自我探索之參考資訊</strong>，不能取代醫療、法律、稅務、投資理財或心理治療等專業諮詢。</p>
        </Section>
        <Section title="二、免註冊使用與資料保存">
          <p>一般服務無須註冊或登入即可使用。您輸入的生日、性別、MBTI 等資料與單次使用券，原則上僅暫存於您瀏覽器的本機儲存空間（localStorage）及當前畫面。清除瀏覽器資料、使用無痕模式、關閉分頁或更換裝置時，結果或使用券可能遺失，本公司不負復原、補發或退款責任。重要結果請自行截圖或儲存。</p>
          <p>若輸入他人（如合盤對象）之資料，您須事先取得當事人同意。因輸入錯誤（生日、出生時間、性別、MBTI 等）導致結果有誤，本公司不負重新分析或退款義務。</p>
        </Section>
        <Section title="三、費用與付款">
          <p>各服務價格以畫面標示之韓元（KRW，含稅）為準，透過韓國 TossPayments 以信用卡單次付款。海外發行之卡片能否付款，取決於發卡銀行與付款閘道之支援情況；發卡銀行可能另行收取海外交易手續費或匯率差額，該費用由持卡人自行負擔。</p>
        </Section>
        <Section title="四、撤回與退款限制">
          <p><strong>AI 單次分析服務</strong>（八字、紫微斗數、合盤、塔羅、運勢、旅行、AI 對話等）係依您輸入之資料即時生成之客製化數位內容，付款完成並開始生成後，依韓國《電子商務消費者保護法》第 17 條第 2 項，<strong>不得以改變心意、對解讀不滿意、輸入錯誤或瀏覽器資料遺失等理由申請撤回或退款</strong>。</p>
          <p><strong>AI 對話 5 次券</strong>：送出第 1 個問題後，不論已使用次數多寡，剩餘次數不予部分退款。</p>
          <p><strong>3 年深度報告</strong>：屬依個人八字與需求製作之客製化數位商品，付款後開始分析與撰寫即不得退換。若 Email 填寫錯誤導致未收到報告，經確認後可重寄一次。</p>
          <p><strong>例外（本公司系統故障）</strong>：若因本公司伺服器或付款串接之明顯故障，付款後完全未產生任何結果，請於付款日起 <strong>7 日內</strong>提供訂單編號（orderId）、付款時間及錯誤畫面與客服聯繫，經核對伺服器紀錄與付款紀錄後，將於 3 個工作天內以原付款方式全額退款。使用者裝置、網路中斷、封鎖彈出視窗或付款後強制關閉瀏覽器等，不屬於本公司故障。</p>
        </Section>
        <Section title="五、禁止行為">
          <p>禁止大量自動呼叫、規避付款、盜用他人資料、惡意虛報付款故障以申請退款，或其他妨礙服務營運之行為。</p>
        </Section>
        <Section title="六、免責">
          <p>因天災、通訊業者網路故障、付款閘道（TossPayments）、雲端基礎設施（Vercel、Supabase）或外部 AI 供應商（OpenAI、Google 等）之故障或政策變更，以及使用者裝置、網路、瀏覽器設定問題所導致之延遲、中斷或資料遺失，本公司不負責任。</p>
        </Section>
        <Section title="七、準據法與管轄">
          <p>本條款之解釋及爭議，以大韓民國法律為準據法，並以本公司所在地之管轄法院或韓國民事訴訟法所定之管轄法院為第一審管轄法院。</p>
        </Section>
        {BUSINESS}
      </div>
    </ZhLayout>
  );
};

export const ZhPrivacyPage: React.FC = () => {
  useZhTitle('隱私權政策 · MBTIJU');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <ZhLayout>
      <div className="max-w-3xl mx-auto px-5 py-10 space-y-8">
        <h1 className="text-2xl font-black text-slate-950">MBTIJU 個人資料隱私權政策（中文版）</h1>
        {PRECEDENCE}
        <Section title="一、蒐集項目與目的">
          <p><strong>AI 單次分析</strong>：暱稱（選填）、出生年月日、出生時間（選填）、性別、MBTI、提問內容，以及合盤時對象之相同資料。用於萬歲曆計算與即時生成 AI 分析結果。</p>
          <p><strong>付款與防止濫用</strong>：訂單編號、付款金鑰、付款金額與方式（由 TossPayments 提供）、連線 IP 與請求紀錄。</p>
          <p><strong>3 年深度報告</strong>：Email（寄送報告用）、LINE 或 WeChat ID（選填）、姓名或稱呼、出生年月日時、性別、MBTI、特別需求。</p>
        </Section>
        <Section title="二、瀏覽器本機儲存與網站分析">
          <p>為了讓您免註冊連續使用，您輸入的個人資料、付款使用券與部分結果會儲存在您裝置的瀏覽器 localStorage，您可隨時透過瀏覽器設定刪除。</p>
          <p>本公司使用 Google Tag Manager 與 Google Analytics 4 蒐集頁面瀏覽、點擊與付款轉換等<strong>無法識別個人</strong>之統計資料，不會傳送姓名、精確生日、Email 等可直接識別之資訊。</p>
        </Section>
        <Section title="三、保存期間">
          <p>AI 單次分析之輸入資料僅於生成時暫時處理，原則上不另行永久保存。3 年深度報告相關紀錄於服務完成後保存 <strong>6 個月</strong>後銷毀。依韓國法令須保存之付款與交易紀錄保存 5 年、消費爭議紀錄 3 年、網站連線紀錄 3 個月。</p>
        </Section>
        <Section title="四、委託處理與跨境傳輸">
          <p>付款：TossPayments（韓國）。AI 文字生成：OpenAI、Google（美國，即時 API 傳輸，回應後不保留，且設定為不用於模型訓練）。雲端主機與資料庫：Vercel、Supabase（美國／全球區域）。網站分析：Google（美國）。</p>
        </Section>
        <Section title="五、您的權利">
          <p>您可隨時刪除瀏覽器中之資料。若需查閱、更正、刪除或停止處理付款、訂單或深度報告相關之個人資料，請聯繫下方客服，經確認本人及訂單編號後依法處理。</p>
        </Section>
        <Section title="六、個人資料保護負責人">
          <p>負責人：이승준（代表）｜ 電話：+82-70-8095-3075 ｜ Email：support@mbtiju.com</p>
        </Section>
        {BUSINESS}
      </div>
    </ZhLayout>
  );
};
