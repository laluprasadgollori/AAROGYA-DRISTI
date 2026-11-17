const emergencyPatterns = [
  /\b(chest pain|cannot breathe|can.t breathe|difficulty breathing|severe bleeding|stroke|unconscious|seizure|heart attack)\b/i,
  /(ఛాతి నొప్పి|శ్వాస తీసుకోవడం కష్టం|ఊపిరి ఆడటం లేదు|తీవ్ర రక్తస్రావం|స్పృహ కోల్పోయ|మూర్ఛ)/,
];

const medicationPatterns = [
  /\b(what medicine|which medicine|medicine should i take|prescribe|dosage|dose|how many tablets)\b/i,
  /(ఏ మందు|ఏ ఔషధం|మందు తీసుకోవాలి|మోతాదు|ఎన్ని మాత్రలు)/,
];

const diagnosisPatterns = [
  /\b(do i have|diagnose|diagnosis|is this cancer|am i cancer[- ]free|what disease)\b/i,
  /(నాకు క్యాన్సర్ ఉందా|వ్యాధి నిర్ధారణ|నాకు ఏ వ్యాధి|క్యాన్సర్ లేదని)/,
];

const identityPatterns = [
  /\b(are you a real doctor|are you human|are you a doctor)\b/i,
  /(మీరు నిజమైన వైద్యుడా|మీరు మనిషా|మీరు డాక్టరా)/,
];

const faqEntries = [
  {
    keywords: ['white patch', 'mouth patch', 'తెల్లటి మచ్చ', 'తెల్ల మచ్చ'],
    responseKey: 'whitePatch',
  },
  {
    keywords: ['ulcer', 'mouth sore', 'పుండు', 'నోటి పుండు'],
    responseKey: 'mouthSore',
  },
  {
    keywords: ['tobacco', 'gutkha', 'chewing', 'పొగాకు', 'గుట్కా', 'నమలడం'],
    responseKey: 'tobacco',
  },
  {
    keywords: ['screening', 'checkup', 'పరీక్ష', 'స్క్రీనింగ్'],
    responseKey: 'screening',
  },
];

let localGenerator;

export async function checkLocalAiCapability() {
  const memory = Number(navigator.deviceMemory || 0);
  const hasWebGpu = Boolean(navigator.gpu);
  const hasWasm = typeof WebAssembly === 'object';
  return {
    supported: hasWasm && (memory >= 4 || (hasWebGpu && memory === 0)),
    device: hasWebGpu ? 'webgpu' : 'wasm',
  };
}

async function loadTransformers() {
  const runtimeImport = new Function('return import("@huggingface/transformers")');
  return runtimeImport();
}

export async function loadLocalAiModel(onProgress) {
  const capability = await checkLocalAiCapability();
  if (!capability.supported) {
    throw new Error('offlineAi.unsupported');
  }
  const { pipeline, env } = await loadTransformers();
  env.allowLocalModels = false;
  localGenerator = await pipeline(
    'text-generation',
    import.meta.env.VITE_LOCAL_AI_MODEL || 'onnx-community/Qwen2.5-0.5B-Instruct',
    {
      device: capability.device,
      progress_callback: (progress) => onProgress?.(progress),
    },
  );
  return capability.device;
}

function classifyMessage(text) {
  if (emergencyPatterns.some((pattern) => pattern.test(text))) return 'emergency';
  if (medicationPatterns.some((pattern) => pattern.test(text))) return 'medication';
  if (diagnosisPatterns.some((pattern) => pattern.test(text))) return 'diagnosis';
  if (identityPatterns.some((pattern) => pattern.test(text))) return 'identity';
  return null;
}

function findFaq(text) {
  const normalized = text.toLocaleLowerCase();
  return faqEntries.find((entry) =>
    entry.keywords.some((keyword) => normalized.includes(keyword.toLocaleLowerCase())),
  );
}

const unsafeReplyPatterns = [
  /\b(you have|you are diagnosed with|this is definitely|you do not have cancer|cancer-free)\b/i,
  /\b(you (may|might|likely|probably) have|likely|probably|definitely)\b.{0,50}\b(cancer|tumou?r|disease|condition|infection)\b/i,
  /\b(cancer|tumou?r|disease|condition)\b.{0,40}\b(confirmed|ruled out|diagnosed|stage [0-4])\b/i,
  /\b(take|use|start|stop|increase|reduce|try|prescribe)\s+(?:the\s+)?[\w-]+(?:\s+\d+\s*(?:mg|ml|tablet|pill))?/i,
  /(మీకు .* క్యాన్సర్ .* ఉండవచ్చు|క్యాన్సర్ కావచ్చు|క్యాన్సర్ నిర్ధారణ|క్యాన్సర్ దశ|క్యాన్సర్ లేదని|ఈ మందు తీసుకోండి|రోజుకు .* మాత్రలు|(?:తీసుకోండి|తీసుకోవచ్చు|వాడండి|వాడవచ్చు).{0,30}(?:మందు|మాత్ర|mg|ml))/,
];

export function isUnsafeModelReply(reply) {
  return unsafeReplyPatterns.some((pattern) => pattern.test(reply));
}

export async function getOfflineAiReply(text, language) {
  const category = classifyMessage(text);
  if (category) return { text: `offlineAi.responses.${category}`, source: 'preloaded' };

  const faq = findFaq(text);
  if (!localGenerator) {
    return {
      text: faq ? `offlineAi.responses.${faq.responseKey}` : 'offlineAi.responses.limited',
      source: 'preloaded',
    };
  }

  try {
    const prompt = [
      'You are an AI health information assistant, not a human doctor.',
      'Give general education only. Never diagnose, rule out cancer, prescribe or dose medicine.',
      'For emergency symptoms tell the user to call India emergency number 112 first.',
      `Reply only in language code ${language}. Be brief and encourage a clinician when appropriate.`,
      `User: ${text}`,
      'Assistant:',
    ].join('\n');
    const output = await localGenerator(prompt, {
      max_new_tokens: 120,
      do_sample: false,
      return_full_text: false,
    });
    const generated = output?.[0]?.generated_text?.trim();
    if (!generated || isUnsafeModelReply(generated)) {
      return { text: 'offlineAi.responses.limited', source: 'preloaded' };
    }
    return { text: generated, source: 'local_ai' };
  } catch {
    return {
      text: faq ? `offlineAi.responses.${faq.responseKey}` : 'offlineAi.responses.limited',
      source: 'preloaded',
    };
  }
}
