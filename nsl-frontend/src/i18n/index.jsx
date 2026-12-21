import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useSettings } from '../context/SettingsContext.jsx';

// Interface strings (page 27). Navigation, live-room controls, sentence review and common actions are translated.
// The Nepali strings need a check by a native speaker before release.
const en = {
  'nav.dashboard': 'Dashboard', 'nav.newMeeting': 'New meeting', 'nav.join': 'Join meeting', 'nav.history': 'History',
  'nav.assistant': 'AI Assistant', 'nav.public': 'Public meetings', 'nav.notifications': 'Notifications',
  'nav.profile': 'Profile', 'nav.settings': 'Settings', 'nav.help': 'Help & Support', 'nav.signOut': 'Sign out',
  'common.save': 'Save', 'common.cancel': 'Cancel', 'common.retry': 'Retry', 'common.close': 'Close', 'common.copy': 'Copy',
  'common.language': 'Language', 'common.skipTranscript': 'Skip to transcript', 'common.skipContent': 'Skip to content',
  'review.title': 'Sentence review', 'review.private': 'Private · only you see this',
  'review.autoIn': 'Auto-accepting in {s}s', 'review.manual': 'Manual mode. Accept to share this sentence.',
  'review.paused': 'Timer paused', 'review.offlinePaused': 'Offline. The countdown is paused and nothing is sent.',
  'review.restored': 'Restored after reconnecting. Check it, then accept or reject.',
  'review.accept': 'Accept now', 'review.acceptShort': 'Accept', 'review.edit': 'Edit', 'review.reject': 'Reject',
  'review.saveSend': 'Save & send', 'review.saveQueued': 'Save', 'review.cancelEdit': 'Cancel edit',
  'review.rejected': 'Sentence rejected. Not shared.', 'review.undo': 'Undo',
  'review.autoAccepted': 'Auto-accepted · added to transcript at {t}', 'review.accepted': 'Accepted · added to transcript at {t}',
  'review.spoken': 'Spoken aloud · {v}', 'review.editMessage': 'Edit message', 'review.queued': 'Queued',
  'review.waiting': '{n} sentences waiting', 'review.inOrder': 'Reviewed in order. Only the first counts down.', 'review.inOrderManual': 'Reviewed in order.',
  'review.acceptAll': 'Accept all…', 'review.empty': 'Recognized sentences appear here. You can keep signing while earlier ones wait.',
  'review.sending': 'Sending…', 'review.failed': "Couldn't send. It's still here and nothing was shared.",
  'room.transcript': 'Shared transcript', 'room.onlyAccepted': 'Only accepted messages appear here',
  'room.participants': 'Participants', 'room.controls': 'Meeting controls', 'room.leave': 'Leave', 'room.invite': 'Invite',
  'room.endAll': 'End meeting for all', 'room.typeMessage': 'Type a message to the room…', 'room.manage': 'Manage',
};

const ne = {
  'nav.dashboard': 'ड्यासबोर्ड', 'nav.newMeeting': 'बैठक सुरु गर्नुहोस्', 'nav.join': 'बैठकमा सहभागी हुनुहोस्', 'nav.history': 'इतिहास',
  'nav.assistant': 'एआई सहायक', 'nav.public': 'सार्वजनिक बैठकहरू', 'nav.notifications': 'सूचनाहरू',
  'nav.profile': 'प्रोफाइल', 'nav.settings': 'सेटिङ', 'nav.help': 'सहायता', 'nav.signOut': 'साइन आउट',
  'common.save': 'सुरक्षित गर्नुहोस्', 'common.cancel': 'रद्द गर्नुहोस्', 'common.retry': 'फेरि प्रयास', 'common.close': 'बन्द', 'common.copy': 'प्रतिलिपि',
  'common.language': 'भाषा', 'common.skipTranscript': 'ट्रान्सक्रिप्टमा जानुहोस्', 'common.skipContent': 'मुख्य सामग्रीमा जानुहोस्',
  'review.title': 'वाक्य समीक्षा', 'review.private': 'निजी · तपाईंलाई मात्र देखिन्छ',
  'review.autoIn': '{s} सेकेन्डमा स्वीकार हुन्छ', 'review.manual': 'म्यानुअल मोड। साझा गर्न स्वीकार गर्नुहोस्।',
  'review.paused': 'टाइमर रोकिएको छ', 'review.offlinePaused': 'अफलाइन। गन्ती रोकिएको छ र केही पठाइँदैन।',
  'review.restored': 'पुनः जडानपछि फर्काइएको। जाँचेर स्वीकार वा अस्वीकार गर्नुहोस्।',
  'review.accept': 'स्वीकार गर्नुहोस्', 'review.acceptShort': 'स्वीकार', 'review.edit': 'सम्पादन', 'review.reject': 'अस्वीकार',
  'review.saveSend': 'सुरक्षित गरी पठाउनुहोस्', 'review.saveQueued': 'सुरक्षित गर्नुहोस्', 'review.cancelEdit': 'सम्पादन रद्द',
  'review.rejected': 'वाक्य अस्वीकार गरियो। साझा गरिएन।', 'review.undo': 'पूर्ववत्',
  'review.autoAccepted': 'स्वतः स्वीकार · {t} मा ट्रान्सक्रिप्टमा थपियो', 'review.accepted': 'स्वीकार · {t} मा ट्रान्सक्रिप्टमा थपियो',
  'review.spoken': 'बोलेर सुनाइयो · {v}', 'review.editMessage': 'सन्देश सम्पादन', 'review.queued': 'पालोमा',
  'review.waiting': '{n} वाक्य पर्खिरहेका छन्', 'review.inOrder': 'क्रमैसँग समीक्षा हुन्छ। पहिलोमा मात्र गन्ती चल्छ।', 'review.inOrderManual': 'क्रमैसँग समीक्षा हुन्छ।',
  'review.acceptAll': 'सबै स्वीकार…', 'review.empty': 'चिनिएका वाक्य यहाँ देखिन्छन्। अघिल्ला वाक्य पर्खिँदा पनि संकेत गरिरहन सक्नुहुन्छ।',
  'review.sending': 'पठाउँदै…', 'review.failed': 'पठाउन सकिएन। वाक्य यहीँ छ र केही साझा भएको छैन।',
  'room.transcript': 'साझा ट्रान्सक्रिप्ट', 'room.onlyAccepted': 'स्वीकार गरिएका सन्देश मात्र यहाँ देखिन्छन्',
  'room.participants': 'सहभागीहरू', 'room.controls': 'बैठक नियन्त्रण', 'room.leave': 'छोड्नुहोस्', 'room.invite': 'निम्तो',
  'room.endAll': 'सबैका लागि बैठक अन्त्य', 'room.typeMessage': 'कोठामा सन्देश लेख्नुहोस्…', 'room.manage': 'व्यवस्थापन',
};

const DICTS = { en, ne };
const Ctx = createContext(null);

export function I18nProvider({ children }) {
  const { settings } = useSettings();
  const lang = DICTS[settings.language] ? settings.language : 'en';
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const t = useCallback((key, vars) => {
    let s = DICTS[lang][key] ?? en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  }, [lang]);
  const value = useMemo(() => ({ t, lang }), [t, lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx);
export const LANGUAGES = [['en', 'English'], ['ne', 'नेपाली']];
