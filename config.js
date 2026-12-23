// ====== ТЦҮЗГ Видео Сургалтын Портал — Тохиргоо ======
window.SITE_CONFIG = {
  orgName: 'Төрийн цахим үйлчилгээний зохицуулалтын газар',
  shortName: 'ТЦҮЗГ',
  portalTitle: 'Цахим системүүдийн видео сургалтын портал',
  tagline: 'Төрийн цахим системүүдэд бүртгүүлэх, ашиглах видео заавар болон шууд асуулт хариултын нэгдсэн сан',
  // Supabase: зөвхөн нийтэд ил (publishable) түлхүүр. Нууц түлхүүр энд БИЧЭХГҮЙ.
  supabaseUrl: 'https://pmnadiypsqffxzepixjd.supabase.co',
  supabaseKey: 'sb_publishable_qnUhaHRuB1nQSfvtjru-DQ_53Ijeet6',
  loginDomain: 'file-portal.local'
};

// ====== SMS OTP Тохиргоо ======
// Дараа нь MessagePro / CallPro / Twilio SMS API холбох үед зөвхөн энд өөрчилнө:
//   mode: 'sms'
//   provider: 'messagepro' | 'callpro' | 'twilio'
//   edgeFunctionUrl: 'https://pmnadiypsqffxzepixjd.supabase.co/functions/v1/send-training-otp'
// UI болон баталгаажуулах урсгалд ямар ч өөрчлөлт хийх шаардлагагүй.
window.SMS_CONFIG = {
  mode: 'demo',
  provider: 'none',
  edgeFunctionUrl: '',
  resendSeconds: 60
};
