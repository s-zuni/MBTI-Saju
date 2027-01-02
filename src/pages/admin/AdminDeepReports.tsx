import React, { useState, useEffect } from 'react';
import { supabase } from '../../supabaseClient';
import { Loader2, Search, Sparkles, ChevronDown, ChevronUp, Copy, X, Download, Mail, MessageCircle, RefreshCw, FileText, Plus } from 'lucide-react';
import { DEEP_REPORT_TYPE_LABEL } from '../../config/deepReportConfig';
import { calculateSaju, parseBirthInfo } from '../../utils/sajuUtils';

interface DeepReportRequest {
  id: string;
  order_id: string;
  user_id: string | null;
  email: string;
  kakao_id: string | null;
  birth_info: string;
  mbti: string;
  gender?: string | null;
  report_type: string;
  special_requests: string | null;
  amount: number;
  status: string;
  reservation_date: string;
  created_at: string;
  partner_info?: {
    name: string;
    birth_info?: string;
    mbti?: string;
    relationship?: string;
  } | null;
  generated_data?: any;
  generated_at?: string;
  profiles?: {
    name: string;
  } | null;
  source_channel?: string | null;
}

const CHANNEL_BADGE: Record<string, { label: string; cls: string }> = {
  web: { label: '웹', cls: 'bg-slate-100 text-slate-600' },
  kmong: { label: '크몽', cls: 'bg-amber-100 text-amber-800' },
  idus: { label: '아이디어스', cls: 'bg-orange-100 text-orange-800' },
  smartstore: { label: '스마트스토어', cls: 'bg-emerald-100 text-emerald-800' },
  soomgo: { label: '숨고', cls: 'bg-sky-100 text-sky-800' },
  direct: { label: '직접접수', cls: 'bg-violet-100 text-violet-800' },
};


const AdminDeepReports: React.FC = () => {
  const [requests, setRequests] = useState<DeepReportRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [reportModal, setReportModal] = useState<{
    isOpen: boolean, 
    content: string, 
    title: string, 
    currentReq?: DeepReportRequest,
    sajuData?: any
  }>({isOpen: false, content: '', title: ''});
  const [isExternalModalOpen, setIsExternalModalOpen] = useState(false);
  const [savingExternal, setSavingExternal] = useState(false);
  const [extForm, setExtForm] = useState({
    channel: 'kmong',
    customerName: '',
    email: '',
    kakaoId: '',
    amount: 29000,
    reportType: DEEP_REPORT_TYPE_LABEL.mbti_saju as string,
    birthDate: '',
    birthTime: '',
    gender: 'female',
    mbti: '',
    specialRequest: '',
    partnerName: '',
    partnerBirthDate: '',
    partnerBirthTime: '',
    partnerMbti: '',
  });

  const handleCreateExternalOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extForm.email.trim() || !extForm.birthDate.trim()) {
      alert('고객 이메일(또는 식별 연락처)과 생년월일은 필수입니다.');
      return;
    }
    if (extForm.reportType === DEEP_REPORT_TYPE_LABEL.couple_dual && !extForm.partnerBirthDate.trim()) {
      alert('2인 커플·인연 합본 리포트는 상대방 생년월일이 필수입니다.');
      return;
    }
    setSavingExternal(true);
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const orderId = `EXT_${extForm.channel.toUpperCase()}_${Date.now()}`;
      const { error } = await supabase.from('deep_report_requests').insert({
        order_id: orderId,
        user_id: null,
        email: extForm.email.trim(),
        kakao_id: extForm.kakaoId.trim() || `${extForm.channel.toUpperCase()}_BUYER`,
        birth_info: `${extForm.birthDate} ${extForm.birthTime || ''}`.trim(),
        mbti: extForm.mbti.trim().toUpperCase() || null,
        gender: extForm.gender,
        report_type: extForm.reportType,
        special_requests: [
          extForm.customerName.trim() ? `[구매자명] ${extForm.customerName.trim()}` : '',
          extForm.specialRequest.trim(),
        ].filter(Boolean).join('\n') || null,
        amount: Number(extForm.amount) || 29000,
        status: 'paid',
        reservation_date: todayStr,
        source_channel: extForm.channel,
        partner_info: extForm.partnerBirthDate.trim()
          ? {
              name: extForm.partnerName.trim() || '상대방',
              birth_info: `${extForm.partnerBirthDate} ${extForm.partnerBirthTime || ''}`.trim(),
              mbti: extForm.partnerMbti.trim().toUpperCase() || undefined,
              relationship: 'lover',
            }
          : null,
      });
      if (error) throw error;
      alert(`외부 마켓 주문(${orderId})이 등록되었습니다.`);
      setIsExternalModalOpen(false);
      setExtForm({
        channel: 'kmong',
        customerName: '',
        email: '',
        kakaoId: '',
        amount: 29000,
        reportType: DEEP_REPORT_TYPE_LABEL.mbti_saju,
        birthDate: '',
        birthTime: '',
        gender: 'female',
        mbti: '',
        specialRequest: '',
        partnerName: '',
        partnerBirthDate: '',
        partnerBirthTime: '',
        partnerMbti: '',
      });
      fetchRequests();
    } catch (err: any) {
      alert(`등록 실패: ${err?.message || '오류'}`);
    } finally {
      setSavingExternal(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    try {
      const { data, error } = await supabase
        .from('deep_report_requests')
        .select(`
          *,
          profiles:user_id (id, name, role)
        `)
        .neq('status', 'pending_payment')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (err: any) {
      console.error('Error fetching requests:', err);
      alert(`신청 내역을 불러오는 중 오류가 발생했습니다: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // 비회원의 경우 email @ 앞부분 또는 '비회원'으로 표시
  const getDisplayName = (req: DeepReportRequest): string => {
    if (req.profiles?.name) return req.profiles.name;
    if (req.email) return req.email.split('@')[0] || '비회원';
    return '비회원';
  };

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      const { error } = await supabase
        .from('deep_report_requests')
        .update({ status: newStatus })
        .eq('id', id);

      if (error) throw error;
      alert('상태가 업데이트되었습니다.');
      fetchRequests();
    } catch (error) {
      console.error('Error updating status:', error);
      alert('상태 업데이트에 실패했습니다.');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text || '');
    alert('클립보드에 복사되었습니다.');
  };

  const handleDownloadPDF = async () => {
    if (!reportModal.sajuData) {
      alert('분석 데이터가 아직 완전히 구조화되지 않았거나 생성 중입니다. 잠시만 기다려주세요.');
      return;
    }
    setIsExporting(true);

    try {
      const filename = `프리미엄_심층리포트_${getDisplayName(reportModal.currentReq!)}_${new Date().toISOString().split('T')[0]}.pdf`;
      
      const [{ generateReactPDF }, { DeepReportReactPDF }] = await Promise.all([
        import('../../utils/pdfGenerator'),
        import('../../components/pdf/DeepReportReactPDF'),
      ]);
      const component = (
        <DeepReportReactPDF 
          sajuData={reportModal.sajuData} 
          parsedContent={reportModal.sajuData} 
          clientName={getDisplayName(reportModal.currentReq!)} 
        />
      );

      await generateReactPDF(component, filename);
    } catch (err: any) {
      console.error('PDF generation error:', err);
      alert(`PDF 생성 중 오류가 발생했습니다: ${err?.message || '알 수 없는 오류'}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadDocx = async () => {
    if (!reportModal.sajuData) {
      alert('분석 데이터가 아직 완전히 구조화되지 않았거나 생성 중입니다. 잠시만 기다려주세요.');
      return;
    }
    setIsExporting(true);

    try {
      const { generateDocx } = await import('../../utils/docxGenerator');
      await generateDocx(
        reportModal.sajuData,
        reportModal.sajuData,
        getDisplayName(reportModal.currentReq!)
      );
    } catch (err: any) {
      console.error('DOCX generation error:', err);
      alert(`DOCX 생성 중 오류가 발생했습니다: ${err?.message || '알 수 없는 오류'}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleSendEmail = () => {
    const req = reportModal.currentReq;
    if (!req || !req.email) return alert('이메일 정보가 없습니다.');
    
    const displayName = getDisplayName(req);
    const subject = encodeURIComponent(`[MBTI-Saju] ${displayName}님의 프리미엄 심층 리포트가 완성되었습니다.`);
    const body = encodeURIComponent(`안녕하세요, ${displayName}님.\n\n요청하신 프리미엄 심층 리포트가 완성되어 전달드립니다.\n(이곳에 다운로드한 PDF 파일을 첨부해 주세요)\n\n감사합니다.`);
    
    window.location.href = `mailto:${req.email}?subject=${subject}&body=${body}`;
    
    if (window.confirm('상태를 [발송완료]로 변경하시겠습니까?')) {
      handleUpdateStatus(req.id, 'completed');
    }
  };

  const handleSendKakao = () => {
    const req = reportModal.currentReq;
    if (!req || !req.kakao_id) return alert('카카오톡 ID 정보가 없습니다.');
    
    alert(`카카오톡 ID: ${req.kakao_id} 고객에게 발송을 위한 연동 준비 중입니다.`);
    if (window.confirm('상태를 [발송완료]로 변경하시겠습니까?')) {
      handleUpdateStatus(req.id, 'completed');
    }
  };

  const generateAIReport = async (req: DeepReportRequest) => {
    setGeneratingId(req.id);
    let generatedText = '';
    
    // To satisfy ESLint no-loop-func, we declare these updaters here
    const updateModalContent = (content: string) => {
      setReportModal(prev => ({ ...prev, content }));
    };

    const updateModalSajuData = (newData: any) => {
      setReportModal(prev => ({ 
        ...prev, 
        sajuData: { ...prev.sajuData, ...newData } 
      }));
    };

    const setModalTitle = (title: string) => {
      setReportModal(prev => ({ ...prev, title }));
    };

    let initialSaju = null;
    try {
      const { birthDate: bDate, birthTime: bTime } = parseBirthInfo(req.birth_info);
      initialSaju = calculateSaju(bDate, bTime ?? null, req.gender || undefined);
    } catch (e) {
      console.error('Initial saju calculation failed:', e);
    }

    const displayName = getDisplayName(req);
    setReportModal({ 
      isOpen: true, 
      content: '', 
      title: `${displayName}님의 리포트 생성 중...`, 
      currentReq: req,
      sajuData: {
        userSaju: initialSaju,
        reportType: req.report_type,
        mbti: req.mbti,
        clientName: displayName,
        birthInfo: req.birth_info,
      }
    });

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const response = await fetch('/api/generate-deep-report', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          name: req.profiles?.name,
          mbti: req.mbti,
          birthInfo: req.birth_info,
          report_type: req.report_type,
          gender: req.gender || undefined,
          specialRequest: req.special_requests,
          partnerInfo: req.partner_info
        })
      });

      if (!response.ok) throw new Error('API 응답 에러');

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (reader) {
        setModalTitle(`${getDisplayName(req)}님의 심층 리포트`);
        
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          generatedText += chunk;
          
          let cleanText = generatedText.trim();
          if (cleanText.startsWith('```')) {
             cleanText = cleanText.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '');
          }

          const tryParse = (txt: string) => {
            try { return JSON.parse(txt); } catch { return null; }
          };
          const tryRepair = (txt: string) => {
            try {
              let r = txt.trim();
              r = r.replace(/,\s*([}\]])/g, '$1');
              const ob = (r.match(/{/g)||[]).length, cb = (r.match(/}/g)||[]).length;
              if (ob > cb) r += '}'.repeat(ob - cb);
              const oa = (r.match(/\[/g)||[]).length, ca = (r.match(/\]/g)||[]).length;
              if (oa > ca) r += ']'.repeat(oa - ca);
              return JSON.parse(r);
            } catch { return null; }
          };

          const parsed = tryParse(cleanText) || tryRepair(cleanText);
          if (parsed) {
            updateModalSajuData(parsed);
            
            // Collect all strings from the nested object for preview
            const allStrings: string[] = [];
            const collectStrings = (obj: any) => {
              if (!obj) return;
              if (typeof obj === 'string') {
                if (obj.length > 20) allStrings.push(obj);
              } else if (typeof obj === 'object') {
                Object.values(obj).forEach(collectStrings);
              }
            };
            collectStrings(parsed);
            updateModalContent(allStrings.join('\n\n'));
          }
        }

        // After stream ends: Final parse and SAVE to database
        let finalData: any = null;
        try {
          let cleanText = generatedText.trim();
          if (cleanText.startsWith('```')) {
             cleanText = cleanText.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '');
          }
          finalData = JSON.parse(cleanText);
        } catch (e) {
          console.error('Final parse failed, trying repair:', e);
          // Try repair one last time
          let r = generatedText.trim();
          if (r.startsWith('```')) r = r.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '');
          r = r.replace(/,\s*([}\]])/g, '$1');
          const ob = (r.match(/{/g)||[]).length, cb = (r.match(/}/g)||[]).length;
          if (ob > cb) r += '}'.repeat(ob - cb);
          const oa = (r.match(/\[/g)||[]).length, ca = (r.match(/\]/g)||[]).length;
          if (oa > ca) r += ']'.repeat(oa - ca);
          try { finalData = JSON.parse(r); } catch (e2) { console.error('Final repair failed:', e2); }
        }

        if (finalData) {
          // Merge with initial metadata
          const enrichedData = {
            ...finalData,
            userSaju: finalData.userSaju || initialSaju,
            reportType: req.report_type,
            mbti: req.mbti,
            clientName: getDisplayName(req),
            birthInfo: req.birth_info,
            generated_at: new Date().toISOString()
          };
          
          updateModalSajuData(enrichedData);

          // SAVE TO SUPABASE
          try {
            const { error: updateError } = await supabase
              .from('deep_report_requests')
              .update({ 
                generated_data: enrichedData,
                generated_at: new Date().toISOString()
              })
              .eq('id', req.id);
            
            if (updateError) throw updateError;
            console.log('Report saved to DB');
          } catch (dbErr) {
            console.error('Failed to save report to DB:', dbErr);
          }
        }

        setReportModal(prev => ({
          ...prev,
          title: `${getDisplayName(req)}님의 심층 리포트 (완료)`
        }));
      }

    } catch (error) {
      console.error(error);
      alert('리포트 생성 중 오류가 발생했습니다.');
      setReportModal(prev => ({ ...prev, isOpen: false }));
    } finally {
      setGeneratingId(null);
    }
  };

  const filteredRequests = requests.filter(req => {
    const search = searchTerm.toLowerCase();
    const email = (req.email || '').toLowerCase();
    const orderId = (req.order_id || '').toLowerCase();
    const profileName = (req.profiles?.name || '').toLowerCase();
    const displayName = getDisplayName(req).toLowerCase();
    
    return email.includes(search) ||
           orderId.includes(search) ||
           profileName.includes(search) ||
           displayName.includes(search);
  });

  const displayContent = reportModal.sajuData ? 
    (reportModal.content || `🔮 [분석 데이터 구조화 완료]\n- 핵심 성격: ${reportModal.sajuData.natalChartAnalysis?.details?.[0]?.content?.substring(0, 100) || '분석 중...'}...\n- 재물/성취: ${reportModal.sajuData.wealthAndCareer?.details?.[0]?.content?.substring(0, 100) || '분석 중...'}...\n\n(PDF 생성 버튼을 클릭하면 고품질 프리미엄 리포트로 다운로드됩니다.)`)
    : "리포트 생성이 진행중입니다. 완료 후 다운로드가 가능합니다. (구조화된 데이터 우선 처리 중)";

  return (
    <div className="p-8 bg-slate-50 min-h-screen">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <div>
          <h1 className="text-4xl font-black text-slate-900 mb-2 tracking-tight">심층 리포트 관리</h1>
          <p className="text-slate-500 font-semibold">프리미엄 결합 리포트 신청 및 제작 관리 시스템 (웹 · 크몽 · 아이디어스 · 스마트스토어)</p>
        </div>
        <button
          type="button"
          onClick={() => setIsExternalModalOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>외부 마켓 주문 등록</span>
        </button>
      </div>

      <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-200 overflow-hidden mb-10">
        <div className="p-8 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center bg-white px-5 py-3 border-2 border-slate-100 rounded-2xl max-w-md shadow-inner focus-within:border-violet-500 transition-all">
            <Search className="w-5 h-5 text-slate-400 mr-3" />
            <input
              type="text"
              placeholder="이름, 이메일, 주문번호 검색..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-slate-900 bg-transparent border-none outline-none text-sm font-bold placeholder:text-slate-300"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center h-96">
            <Loader2 className="w-12 h-12 animate-spin text-violet-600" />
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="py-24 text-center">
             <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Search className="w-8 h-8 text-slate-300" />
             </div>
             <p className="text-slate-400 font-bold">검색 결과가 없거나 신청 내역이 비어있습니다.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50/80 border-b border-slate-100 text-[11px] uppercase font-black text-slate-400 tracking-widest">
                <tr>
                  <th className="px-8 py-5">주문정보</th>
                  <th className="px-8 py-5">신청 내역</th>
                  <th className="px-8 py-5">분석 타입</th>
                  <th className="px-8 py-5 text-center">처리 상태</th>
                  <th className="px-8 py-5 text-right">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRequests.map((req) => (
                  <React.Fragment key={req.id}>
                    <tr className={`hover:bg-violet-50/30 transition-all ${expandedId === req.id ? 'bg-violet-50/20' : ''}`}>
                      <td className="px-8 py-6">
                        <div className="font-black text-slate-900 text-base">{new Date(req.created_at).toLocaleDateString()}</div>
                        <div className="text-[10px] text-slate-400 mt-1 cursor-pointer font-bold tracking-tighter" onClick={() => copyToClipboard(req.order_id)}>
                           ID: {req.order_id.substring(0, 12)}...
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <div className="flex items-center gap-3">
                           <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-black text-slate-500">
                              {(getDisplayName(req)[0] || 'N').toUpperCase()}
                           </div>
                           <div>
                              <div className="font-bold text-slate-900 text-base flex items-center gap-2 flex-wrap">
                                {getDisplayName(req)}
                                {!req.user_id && <span className="text-[10px] font-black px-1.5 py-0.5 bg-slate-100 text-slate-400 rounded-md">비회원</span>}
                                {(() => {
                                  const key = req.source_channel || (req.order_id.startsWith('EXT_') ? req.order_id.split('_')[1]?.toLowerCase() : 'web') || 'web';
                                  const badge = CHANNEL_BADGE[key] || CHANNEL_BADGE.web!;
                                  return (
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${badge.cls}`}>
                                      {badge.label}
                                    </span>
                                  );
                                })()}
                              </div>
                              <div className="text-xs text-slate-500 font-medium">{req.email}</div>
                           </div>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <div className="flex flex-col gap-1">
                           <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-tight ${req.report_type.includes('MBTI') ? 'bg-violet-100 text-violet-700' : 'bg-orange-100 text-orange-700'}`}>
                              {req.report_type}
                           </span>
                           <span className="text-[10px] font-bold text-slate-400 pl-1">📅 {req.reservation_date}</span>
                        </div>
                      </td>
                      <td className="px-8 py-6 text-center">
                        <select
                          value={req.status}
                          onChange={(e) => handleUpdateStatus(req.id, e.target.value)}
                          className={`text-xs font-black rounded-xl px-4 py-2 outline-none cursor-pointer border-2 transition-all ${req.status === 'completed' ? 'bg-green-50 text-green-700 border-green-100 hover:border-green-300' : 'bg-blue-50 text-blue-700 border-blue-100 hover:border-blue-300'}`}
                        >
                          <option value="paid">결제완료 (제작중)</option>
                          <option value="completed">발송완료</option>
                        </select>
                      </td>
                      <td className="px-8 py-6 text-right">
                        <div className="flex gap-2 justify-end">
                           <button 
                             onClick={() => setExpandedId(expandedId === req.id ? null : req.id)}
                             className="p-2.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all"
                           >
                             {expandedId === req.id ? <ChevronUp className="w-6 h-6" /> : <ChevronDown className="w-6 h-6" />}
                           </button>
                           {req.generated_data && (
                             <button
                               onClick={() => {
                                 if (window.confirm('기존 데이터가 영구적으로 삭제되고 새로 분석합니다. 정말 리포트를 재생성하시겠습니까?')) {
                                   generateAIReport(req);
                                 }
                               }}
                               disabled={generatingId !== null}
                               className={`flex items-center gap-1.5 text-xs font-black px-4 py-2.5 rounded-xl transition-all shadow-sm ${
                                generatingId === req.id 
                                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                                  : 'bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-100'
                               }`}
                               title="오류 발생 시 리포트 재생성"
                             >
                               {generatingId === req.id ? <Loader2 className="w-4 h-4 animate-spin"/> : <RefreshCw className="w-3.5 h-3.5" />}
                               재생성
                             </button>
                           )}
                           <button 
                             onClick={() => {
                               if (req.generated_data) {
                                 // Ensure userSaju exists even in legacy data
                                 let data = req.generated_data;
                                 if (!data.userSaju && req.birth_info) {
                                   try {
                                     const { birthDate: bDate, birthTime: bTime } = parseBirthInfo(req.birth_info);
                                     data.userSaju = calculateSaju(bDate, bTime ?? null, req.gender || undefined);
                                   } catch (e) { console.error(e); }
                                 }

                                 setReportModal({
                                   isOpen: true,
                                   content: Object.values(data).filter(v => typeof v === 'string' && v.length > 50).join('\n\n'),
                                   title: `${getDisplayName(req)}님의 심층 리포트`,
                                   currentReq: req,
                                   sajuData: data
                                 });
                               } else {
                                 generateAIReport(req);
                               }
                             }}
                             disabled={generatingId !== null}
                             className={`flex items-center gap-2 text-xs font-black px-5 py-2.5 rounded-xl transition-all shadow-sm ${
                                generatingId === req.id 
                                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                                  : req.generated_data 
                                    ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-blue-100'
                                    : 'bg-violet-600 text-white hover:bg-violet-700 hover:shadow-violet-200 hover:shadow-lg'
                             }`}
                           >
                             {generatingId === req.id ? <Loader2 className="w-4 h-4 animate-spin"/> : <Sparkles className="w-4 h-4" />}
                             {req.generated_data ? '리포트 보기' : '리포트 생성'}
                           </button>
                        </div>
                      </td>
                    </tr>
                    
                    {expandedId === req.id && (
                      <tr className="bg-slate-50/50">
                        <td colSpan={5} className="px-12 py-10">
                            <div className="bg-white p-8 rounded-3xl border-2 border-slate-100 shadow-xl shadow-slate-200/20">
                               <h4 className="font-black text-xl mb-6 text-slate-900 border-b-2 border-slate-50 pb-4 flex items-center justify-between">
                                 <span>신청 상세 데이터</span>
                                 {req.partner_info && <span className="bg-rose-50 text-rose-600 text-[11px] px-3 py-1 rounded-full font-black">궁합 옵션 포함</span>}
                               </h4>
                               
                               <div className="grid md:grid-cols-2 gap-10">
                                  <div className="space-y-6">
                                     <h5 className="text-xs font-black text-violet-500 uppercase tracking-[0.2em] flex items-center gap-2">
                                        <div className="w-1.5 h-4 bg-violet-500 rounded-full"></div> 내담자 본인 데이터
                                     </h5>
                                     <div className="bg-slate-50/50 p-6 rounded-2xl space-y-4">
                                        <div className="flex justify-between items-center">
                                           <span className="text-xs font-bold text-slate-400">생년월일시</span>
                                           <span className="font-black text-slate-800">{req.birth_info}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                           <span className="text-xs font-bold text-slate-400">MBTI 성향</span>
                                           <span className="font-black text-violet-600 uppercase bg-violet-50 px-2 py-0.5 rounded-lg">{req.mbti || '-'}</span>
                                        </div>
                                     </div>
                                  </div>

                                  {req.partner_info && (
                                    <div className="space-y-6">
                                       <h5 className="text-xs font-black text-rose-500 uppercase tracking-[0.2em] flex items-center gap-2">
                                          <div className="w-1.5 h-4 bg-rose-500 rounded-full"></div> 상대방 데이터 (궁합)
                                       </h5>
                                       <div className="bg-rose-50/20 p-6 rounded-2xl space-y-4">
                                          <div className="flex justify-between items-center">
                                             <span className="text-xs font-bold text-slate-400">이름 / 관계</span>
                                             <span className="font-black text-slate-800">{req.partner_info.name} ({req.partner_info.relationship})</span>
                                          </div>
                                          <div className="flex justify-between items-center">
                                             <span className="text-xs font-bold text-slate-400">생년월일 / MBTI</span>
                                             <span className="font-black text-slate-800">{req.partner_info.birth_info} / {req.partner_info.mbti || '-'}</span>
                                          </div>
                                       </div>
                                    </div>
                                  )}

                                  <div className="md:col-span-2">
                                     <h5 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] mb-4">
                                       고객 특별 요청사항
                                     </h5>
                                     <div className="bg-slate-900 text-slate-100 p-8 rounded-3xl font-medium leading-relaxed text-sm shadow-xl whitespace-pre-line">
                                        {req.special_requests || '별도의 요청사항이 없습니다.'}
                                     </div>
                                  </div>

                                  <div className="md:col-span-2 flex items-center justify-between pt-6 border-t border-slate-100 px-2">
                                     <div className="flex gap-8">
                                        <div>
                                           <p className="text-[10px] font-black text-slate-300 uppercase mb-1">이메일</p>
                                           <p className="font-bold text-slate-700">{req.email}</p>
                                        </div>
                                        <div>
                                           <p className="text-[10px] font-black text-slate-300 uppercase mb-1">카카오ID</p>
                                           <p className="font-bold text-slate-700">{req.kakao_id || '-'}</p>
                                        </div>
                                     </div>
                                  </div>
                               </div>
                            </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {reportModal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-[100] p-4 md:p-10">
          <div className="bg-white rounded-[40px] shadow-2xl w-full max-w-7xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-500">
            <div className="flex justify-between items-center p-8 border-b border-slate-100">
              <div className="flex items-center gap-4">
                 <div className="w-14 h-14 bg-violet-600 rounded-2xl flex items-center justify-center shadow-lg shadow-violet-200">
                    <Sparkles className="w-7 h-7 text-white" />
                 </div>
                 <div>
                    <h3 className="font-black text-2xl text-slate-900">{reportModal.title}</h3>
                    <p className="text-sm font-bold text-slate-400 mt-1 flex items-center gap-2">
                       <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                       {generatingId ? 'AI 정밀 분석 작성 중...' : '작성 완료 - 데이터 검토 및 PDF 추출이 가능합니다.'}
                    </p>
                 </div>
              </div>
              <div className="flex gap-3">
                 <button 
                  onClick={handleDownloadPDF}
                  disabled={generatingId !== null || isExporting}
                  className={`px-8 py-4 font-black rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 ${
                      generatingId || isExporting
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                        : 'bg-violet-600 text-white hover:bg-violet-700 hover:shadow-2xl hover:shadow-violet-300'
                  }`}
                 >
                   {isExporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
                   PREMIUM PDF 다운로드
                 </button>
                 <button 
                  onClick={handleDownloadDocx}
                  disabled={generatingId !== null || isExporting}
                  className={`px-8 py-4 font-black rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 ${
                      generatingId || isExporting
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                        : 'bg-blue-600 text-white hover:bg-blue-700 hover:shadow-2xl hover:shadow-blue-300'
                  }`}
                 >
                   {isExporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
                   DOCX 다운로드
                 </button>
                 <button onClick={() => setReportModal(prev => ({...prev, isOpen: false}))} className="p-4 text-slate-300 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-all">
                    <X className="w-8 h-8" />
                 </button>
              </div>
            </div>
            
            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden bg-slate-50/50">
               <div className="w-full lg:w-80 bg-white border-r border-slate-100 p-8 flex flex-col gap-8">
                  <section>
                    <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] mb-6">리포트 관리 액션</h4>
                    <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
                       <button onClick={handleSendEmail} className="w-full py-5 bg-white border-2 border-slate-100 rounded-3xl flex flex-col items-center gap-2 hover:border-violet-500 hover:bg-violet-50/30 transition-all group">
                          <Mail className="w-6 h-6 text-slate-400 group-hover:text-violet-600 transition-colors" />
                          <span className="text-[11px] font-black text-slate-700">이메일 발송</span>
                       </button>
                       <button onClick={handleSendKakao} className="w-full py-5 bg-white border-2 border-slate-100 rounded-3xl flex flex-col items-center gap-2 hover:border-yellow-500 hover:bg-yellow-50/30 transition-all group">
                          <MessageCircle className="w-6 h-6 text-slate-400 group-hover:text-yellow-600 transition-colors" />
                          <span className="text-[11px] font-black text-slate-700">카카오톡 발송</span>
                       </button>
                       <button onClick={() => copyToClipboard(displayContent)} className="w-full py-5 bg-white border-2 border-slate-100 rounded-3xl flex flex-col items-center gap-2 hover:border-slate-900 hover:bg-slate-50 transition-all group">
                          <Copy className="w-6 h-6 text-slate-400 group-hover:text-slate-900 transition-colors" />
                          <span className="text-[11px] font-black text-slate-700">텍스트 복사</span>
                       </button>
                    </div>
                  </section>

                  <div className="mt-auto bg-slate-900 rounded-[32px] p-8 text-white">
                     <h5 className="font-black text-sm mb-3 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-violet-400" /> AI 분석 현황
                     </h5>
                     <p className="text-xs text-slate-400 leading-relaxed font-medium">
                        현재 리포트는 명리학 원칙과 심리학 데이터를 기반으로 순차적으로 생성되고 있습니다. 시각화 데이터는 PDF 생성 시 자동으로 병합됩니다.
                     </p>
                  </div>
               </div>

               <div className="flex-1 p-8 md:p-12 overflow-y-auto custom-scrollbar">
                  <div className="bg-white p-12 md:p-20 rounded-[40px] border border-slate-100 shadow-sm min-h-full max-w-5xl mx-auto">
                     {generatingId && !displayContent && (
                        <div className="flex flex-col items-center justify-center py-32 text-center">
                           <Loader2 className="w-16 h-16 animate-spin text-violet-200 mb-6" />
                           <p className="text-slate-400 font-bold text-lg animate-pulse">분석 알고리즘 가동 중... 잠시만 기다려주세요.</p>
                        </div>
                     )}
                     <div className="prose prose-slate max-w-none prose-headings:font-black prose-p:leading-relaxed prose-p:text-slate-600">
                        <pre className="whitespace-pre-wrap font-sans text-sm md:text-lg leading-[2] text-slate-700">
                           {displayContent}
                        </pre>
                     </div>
                  </div>
               </div>
            </div>
          </div>
        </div>
      )}
      
      {/* 외부 마켓 주문 등록 모달 */}
      {isExternalModalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsExternalModalOpen(false)}
        >
          <form
            onSubmit={handleCreateExternalOrder}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">외부 마켓 주문 등록</h2>
                <p className="text-xs text-slate-500 mt-0.5">크몽 · 아이디어스 · 스마트스토어 주문을 등록하고 PDF를 즉시 생성합니다.</p>
              </div>
              <button type="button" onClick={() => setIsExternalModalOpen(false)} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">판매 채널</label>
                <select
                  value={extForm.channel}
                  onChange={(e) => setExtForm({ ...extForm, channel: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
                >
                  <option value="kmong">크몽 (kmong)</option>
                  <option value="idus">아이디어스 (idus)</option>
                  <option value="smartstore">스마트스토어</option>
                  <option value="soomgo">숨고</option>
                  <option value="direct">직접 접수</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">결제 금액 (원)</label>
                <input
                  type="number"
                  value={extForm.amount}
                  onChange={(e) => setExtForm({ ...extForm, amount: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-slate-600 block mb-1">리포트 종류</label>
                <select
                  value={extForm.reportType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setExtForm({
                      ...extForm,
                      reportType: nextType,
                      amount: nextType === DEEP_REPORT_TYPE_LABEL.couple_dual ? 39000 : 29000,
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
                >
                  <option value={DEEP_REPORT_TYPE_LABEL.mbti_saju}>{DEEP_REPORT_TYPE_LABEL.mbti_saju}</option>
                  <option value={DEEP_REPORT_TYPE_LABEL.saju}>{DEEP_REPORT_TYPE_LABEL.saju}</option>
                  <option value={DEEP_REPORT_TYPE_LABEL.couple_dual}>{DEEP_REPORT_TYPE_LABEL.couple_dual}</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">구매자명</label>
                <input
                  type="text"
                  value={extForm.customerName}
                  onChange={(e) => setExtForm({ ...extForm, customerName: e.target.value })}
                  placeholder="예: 김민지"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">고객 이메일 *</label>
                <input
                  type="email"
                  required
                  value={extForm.email}
                  onChange={(e) => setExtForm({ ...extForm, email: e.target.value })}
                  placeholder="buyer@email.com"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">생년월일 *</label>
                <input
                  type="date"
                  required
                  value={extForm.birthDate}
                  onChange={(e) => setExtForm({ ...extForm, birthDate: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">태어난 시간 (선택)</label>
                <input
                  type="text"
                  value={extForm.birthTime}
                  onChange={(e) => setExtForm({ ...extForm, birthTime: e.target.value })}
                  placeholder="예: 14:30 또는 모름"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">성별 *</label>
                <select
                  value={extForm.gender}
                  onChange={(e) => setExtForm({ ...extForm, gender: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="female">여성</option>
                  <option value="male">남성</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">MBTI (선택)</label>
                <input
                  type="text"
                  maxLength={4}
                  value={extForm.mbti}
                  onChange={(e) => setExtForm({ ...extForm, mbti: e.target.value.toUpperCase() })}
                  placeholder="예: INFP"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm uppercase"
                />
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <p className="text-xs font-bold text-slate-600 mb-2">상대방 정보 (2인 합본/궁합 추가 시)</p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={extForm.partnerName}
                    onChange={(e) => setExtForm({ ...extForm, partnerName: e.target.value })}
                    placeholder="상대방 이름"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <input
                    type="date"
                    value={extForm.partnerBirthDate}
                    onChange={(e) => setExtForm({ ...extForm, partnerBirthDate: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <input
                    type="text"
                    value={extForm.partnerBirthTime}
                    onChange={(e) => setExtForm({ ...extForm, partnerBirthTime: e.target.value })}
                    placeholder="상대방 시간 (예: 모름)"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <input
                    type="text"
                    maxLength={4}
                    value={extForm.partnerMbti}
                    onChange={(e) => setExtForm({ ...extForm, partnerMbti: e.target.value.toUpperCase() })}
                    placeholder="상대방 MBTI"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm uppercase"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-slate-600 block mb-1">고객 요청사항 / 고민</label>
                <textarea
                  value={extForm.specialRequest}
                  onChange={(e) => setExtForm({ ...extForm, specialRequest: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm resize-none"
                  placeholder="크몽/스마트스토어 주문서에 적힌 고민 내용"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsExternalModalOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={savingExternal}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {savingExternal && <Loader2 className="w-4 h-4 animate-spin" />}
                등록하기
              </button>
            </div>
          </form>
        </div>
      )}

      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar { width: 8px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #f8fafc; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #cbd5e1; }
      `}} />

    </div>
  );
};

export default AdminDeepReports;
