import { GoogleGenAI, Type } from '@google/genai'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clipboard,
  FileImage,
  FileText,
  Fingerprint,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  Moon,
  ScanLine,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react'

type ExtractedFields = {
  surname: string
  givenName: string
  otherNames: string
  dateOfBirth: string
  sex: 'Male' | 'Female' | ''
  nin: string
  primaryPhone: string
  secondaryPhone: string
  email: string
  poBox: string
  district: string
  county: string
  subCounty: string
  parish: string
  village: string
  address: string
  educationLevel: string
  educationComment: string
  disabilityTypeId: string
  otherDisability: string
  disabilityCauses: string[]
  householdSize: string
  livesInSlums: string
  hivStatus: string
  isSingleParent: string
  disabilitySeverityId: string
  functionalLimitation: string
}

type FaceCrop = { imageIndex: number; ymin: number; xmin: number; ymax: number; xmax: number }
type QueueFile = { id: string; file: File; mimeType: string; base64: string; preview?: string }
type DmisData = ExtractedFields & {
  financialYear: string
  quarter: string
  caretaking: string
  knowWhenBorn: string
  croppedPhoto: string
}

const emptyFields: ExtractedFields = {
  surname: '', givenName: '', otherNames: '', dateOfBirth: '', sex: '', nin: '',
  primaryPhone: '', secondaryPhone: '', email: '', poBox: '', district: '', county: '',
  subCounty: '', parish: '', village: '', address: '', educationLevel: '', educationComment: '',
  disabilityTypeId: '', otherDisability: '', disabilityCauses: [], householdSize: '', livesInSlums: '',
  hivStatus: '', isSingleParent: '', disabilitySeverityId: '', functionalLimitation: '',
}
const totalFieldCount = Object.keys(emptyFields).length
const disabilityTypeOptions = [
  { value: '1', label: 'DEAF' },
  { value: '2', label: 'DEAFBLIND' },
  { value: '3', label: 'BLINDNESS' },
  { value: '4', label: 'SPEECH & VOICE' },
  { value: '5', label: 'PHYSICAL DISABILITY' },
  { value: '6', label: 'MENTAL/INTELLECTUAL & NEUROLOGICAL' },
  { value: '7', label: 'LITTLE PEOPLE' },
  { value: '8', label: 'ALBINISM' },
  { value: '9', label: 'MULTIPLE DISABILITIES' },
  { value: '10', label: 'OTHER DISABILITY' },
]

const fieldGroups: { title: string; fields: { key: keyof ExtractedFields; label: string; type?: string; optionalWhenMissing?: boolean }[] }[] = [
  { title: 'Part 1A · Beneficiary details', fields: [
    { key: 'surname', label: 'Surname' }, { key: 'givenName', label: 'Given name' },
    { key: 'otherNames', label: 'Other names' }, { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
    { key: 'sex', label: 'Sex' }, { key: 'nin', label: 'National ID number (NIN)' },
  ] },
  { title: 'Part 1B · Contact information', fields: [
    { key: 'primaryPhone', label: 'Primary phone' }, { key: 'secondaryPhone', label: 'Secondary phone', optionalWhenMissing: true },
    { key: 'email', label: 'Email address', type: 'email', optionalWhenMissing: true },
    { key: 'poBox', label: 'P.O. Box', optionalWhenMissing: true },
  ] },
  { title: 'Part 2 · Location', fields: [
    { key: 'district', label: 'District' }, { key: 'county', label: 'County' },
    { key: 'subCounty', label: 'Sub-county' }, { key: 'parish', label: 'Parish' },
    { key: 'village', label: 'Village' }, { key: 'address', label: 'Physical address' },
  ] },
  { title: 'Part 3 · Education', fields: [
    { key: 'educationLevel', label: 'Education level' },
    { key: 'educationComment', label: 'Education comment', optionalWhenMissing: true },
  ] },
  { title: 'Part 4 · Disability & household', fields: [
    { key: 'disabilityTypeId', label: 'Disability type' },
    { key: 'otherDisability', label: 'Other disability', optionalWhenMissing: true },
    { key: 'disabilityCauses', label: 'Disability causes' },
    { key: 'householdSize', label: 'Household size' }, { key: 'livesInSlums', label: 'Lives in slums' },
    { key: 'hivStatus', label: 'HIV status' }, { key: 'isSingleParent', label: 'Single parent' },
  ] },
  { title: 'Part 5 · Functional assessment', fields: [
    { key: 'disabilitySeverityId', label: 'Disability severity' },
    { key: 'functionalLimitation', label: 'Functional limitation' },
  ] },
]

const promptText = `Analyze all attached images and PDF pages together as a single unified record. Combine details from front and back of IDs. If 'Target Person Name' is provided, extract ONLY details for that person. CRITICAL: If any field is missing, unreadable, or not explicitly present in the documents, return an empty string "" — NEVER guess, infer, or make up placeholder values.
Extract only the required and essential DMIS details. Combine the ID photocopy and the joint multi-person PDF/document into one unified record. Use the ID photocopy for NIN, date of birth, exact spelling of names, and residence. If 'Target Person Name' is provided, use it to identify only that person in the joint document and take that person's phone number, education, disability type/cause/severity, and household information from it; combine those details with the matching person's ID photocopy details. Return secondaryPhone, email, and poBox only when each is explicitly present. Return educationComment only when explicitly present. otherNames must only contain names explicitly shown on the ID. Map explicitly stated disability text to disabilityTypeId using these exact DMIS codes: "1" DEAF; "2" DEAFBLIND; "3" BLINDNESS; "4" SPEECH & VOICE; "5" PHYSICAL DISABILITY (including explicitly stated missing limbs or amputations); "6" MENTAL/INTELLECTUAL & NEUROLOGICAL; "7" LITTLE PEOPLE; "8" ALBINISM; "9" MULTIPLE DISABILITIES; "10" OTHER DISABILITY. Return "" when no disability type is stated. Never infer a disability type from unrelated details. Return otherDisability only when the document explicitly states a description for an "OTHER DISABILITY" classification; otherwise "". Return disabilityCauses as an array of explicitly stated causes, or [] if none are stated. Return householdSize only if stated. Return livesInSlums, hivStatus, and isSingleParent only when explicitly stated, otherwise "". Return disabilitySeverityId as "1", "2", or "3" only when explicitly stated, otherwise "". Return functionalLimitation only when explicitly stated, otherwise "". Use "" for every missing string field. Do not extract or infer Part 6 services or Part 7 support checkbox selections.
Look across all uploaded images for the person's photograph. PRIORITY RULE: If a separate physical passport-size photograph is stapled, clipped, or attached anywhere on the sheet (especially near the top corner), return the bounding box [ymin, xmin, ymax, xmax] of that attached passport photograph (cropping cleanly inside the photo's paper edges, excluding staples or surrounding white paper). Only fall back to the small portrait printed inside the National ID card itself if no separate passport photo is attached. faceCrop.imageIndex is the 0-based index of the image containing that chosen passport photo, or -1 if none exists. Provide coordinates normalized 0–1000.`

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    surname: { type: Type.STRING }, givenName: { type: Type.STRING }, otherNames: { type: Type.STRING },
    dateOfBirth: { type: Type.STRING },
    sex: { type: Type.STRING, description: 'Male, Female, or empty string if not found' },
    nin: { type: Type.STRING }, primaryPhone: { type: Type.STRING }, secondaryPhone: { type: Type.STRING },
    email: { type: Type.STRING }, poBox: { type: Type.STRING }, district: { type: Type.STRING }, county: { type: Type.STRING },
    subCounty: { type: Type.STRING }, parish: { type: Type.STRING }, village: { type: Type.STRING },
    address: { type: Type.STRING }, educationLevel: { type: Type.STRING }, educationComment: { type: Type.STRING },
    disabilityTypeId: { type: Type.STRING, description: 'DMIS disability type code 1-10 mapped from explicitly stated text, or empty string if none' },
    otherDisability: { type: Type.STRING }, disabilityCauses: { type: Type.ARRAY, items: { type: Type.STRING } },
    householdSize: { type: Type.STRING }, livesInSlums: { type: Type.STRING }, hivStatus: { type: Type.STRING },
    isSingleParent: { type: Type.STRING }, disabilitySeverityId: { type: Type.STRING },
    functionalLimitation: { type: Type.STRING },
    faceCrop: {
      type: Type.OBJECT,
      description: 'Look across all uploaded images for the person\'s photograph. PRIORITY RULE: If a separate physical passport-size photograph is stapled, clipped, or attached anywhere on the sheet (especially near the top corner), return the bounding box [ymin, xmin, ymax, xmax] of that attached passport photograph (cropping cleanly inside the photo\'s paper edges, excluding staples or surrounding white paper). Only fall back to the small portrait printed inside the National ID card itself if no separate passport photo is attached. imageIndex is the 0-based index of the image containing that chosen passport photo, or -1 if none exists.',
      properties: {
        imageIndex: { type: Type.INTEGER }, ymin: { type: Type.INTEGER }, xmin: { type: Type.INTEGER },
        ymax: { type: Type.INTEGER }, xmax: { type: Type.INTEGER },
      },
      required: ['imageIndex', 'ymin', 'xmin', 'ymax', 'xmax'],
    },
  },
  required: [
    'surname', 'givenName', 'otherNames', 'dateOfBirth', 'sex', 'nin', 'primaryPhone', 'secondaryPhone',
    'email', 'poBox', 'district', 'county', 'subCounty', 'parish', 'village', 'address', 'educationLevel',
    'educationComment', 'disabilityTypeId', 'otherDisability', 'disabilityCauses', 'householdSize', 'livesInSlums', 'hivStatus',
    'isSingleParent', 'disabilitySeverityId', 'functionalLimitation', 'faceCrop',
  ],
}

function bytesToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This image could not be opened. Please try another photo.'))
    image.src = src
  })
}

async function compressImage(file: File) {
  const source = await loadImage(URL.createObjectURL(file))
  const scale = Math.min(1, 1600 / source.naturalWidth)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(source.naturalWidth * scale)
  canvas.height = Math.round(source.naturalHeight * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Image compression is not available in this browser.')
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  URL.revokeObjectURL(source.src)
  return { dataUrl, base64: dataUrl.split(',')[1] }
}

async function cropPortrait(sourceData: string, crop: FaceCrop) {
  const image = await loadImage(sourceData)
  const left = Math.max(0, Math.min(999, crop.xmin)) / 1000 * image.naturalWidth
  const top = Math.max(0, Math.min(999, crop.ymin)) / 1000 * image.naturalHeight
  const right = Math.max(1, Math.min(1000, crop.xmax)) / 1000 * image.naturalWidth
  const bottom = Math.max(1, Math.min(1000, crop.ymax)) / 1000 * image.naturalHeight
  const width = right - left
  const height = bottom - top
  if (width <= 0 || height <= 0) throw new Error('The portrait crop coordinates were invalid.')
  const padX = width * 0.02
  const padY = height * 0.02
  const x = Math.max(0, left - padX)
  const y = Math.max(0, top - padY)
  const cropWidth = Math.min(image.naturalWidth - x, width + padX * 2)
  const cropHeight = Math.min(image.naturalHeight - y, height + padY * 2)
  const canvas = document.createElement('canvas')
  let outputWidth = Math.max(1, Math.round(cropWidth))
  let outputHeight = Math.max(1, Math.round(cropHeight))
  canvas.width = outputWidth
  canvas.height = outputHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Portrait cropping is not available in this browser.')
  let quality = 0.92
  let dataUrl = ''
  const maxBytes = 900 * 1024
  const drawCrop = () => {
    context.drawImage(image, x, y, cropWidth, cropHeight, 0, 0, outputWidth, outputHeight)
    dataUrl = canvas.toDataURL('image/jpeg', quality)
  }
  const getJpegBytes = () => {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
    return Math.floor(base64.length * 3 / 4) - padding
  }
  drawCrop()
  while (getJpegBytes() > maxBytes) {
    if (quality > 0.5) {
      quality = Math.max(0.5, quality - 0.1)
    } else {
      outputWidth = Math.max(1, Math.floor(outputWidth * 0.85))
      outputHeight = Math.max(1, Math.floor(outputHeight * 0.85))
      canvas.width = outputWidth
      canvas.height = outputHeight
      quality = 0.82
    }
    drawCrop()
  }
  return dataUrl
}

function createDmisScript(data: DmisData) {
  const payload = JSON.stringify(data)
  return `(function () {
  const data = ${payload};
  function setInput(name, val) {
    if (!val) return;
    const el = document.querySelector('[name="' + name + '"]');
    if (!el) return;
    el.value = val;
    ['input', 'change', 'blur'].forEach(function (type) { el.dispatchEvent(new Event(type, { bubbles: true })); });
  }
  function clickRadio(name, val) {
    if (!val) return;
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    const normalized = String(val).trim().toLowerCase();
    const el = radios.find(function (item) {
      if (item.name !== name) return false;
      if (item.value === String(val)) return true;
      return Array.from(item.labels || []).some(function (label) {
        return label.textContent.trim().toLowerCase() === normalized;
      });
    });
    if (el) {
      el.checked = true;
      el.click();
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (window.jQuery) window.jQuery(el).prop('checked', true).trigger('click').trigger('change');
    }
  }
  function clickCheckboxes(name, values) {
    if (!Array.isArray(values) || !values.length) return;
    const selected = values.map(function (value) { return String(value).trim().toLowerCase(); });
    document.querySelectorAll('input[type="checkbox"]').forEach(function (el) {
      if (el.name === name && selected.indexOf(String(el.value).trim().toLowerCase()) !== -1 && !el.checked) el.click();
    });
  }
  function setChosenByValue(name, val) {
    if (!val) return;
    const sel = document.querySelector('select[name="' + name + '"]');
    if (!sel) return;
    const option = Array.from(sel.options).find(function (item) { return item.value === val; });
    if (!option) return;
    sel.value = option.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    if (window.jQuery) window.jQuery(sel).trigger('chosen:updated').trigger('change');
  }
  function setChosenByText(name, text) {
    if (!text) return;
    const sel = document.querySelector('select[name="' + name + '"]');
    if (!sel) return;
    const option = Array.from(sel.options).find(function (item) { return item.text.trim().toLowerCase() === text.trim().toLowerCase(); });
    if (!option) return;
    sel.value = option.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    if (window.jQuery) window.jQuery(sel).trigger('chosen:updated').trigger('change');
  }
  function normalizeLocation(text) {
    return String(text || '')
      .toUpperCase()
      .replace(/\\bSUB[\\s-]*COUNTY\\b/g, ' ')
      .replace(/\\bS\\/C\\b/g, ' ')
      .replace(/\\bTOWN\\s+COUNCIL\\b/g, ' ')
      .replace(/\\bT\\/C\\b/g, ' ')
      .replace(/\\bMUNICIPALITY\\b/g, ' ')
      .replace(/\\bDIVISION\\b/g, ' ')
      .replace(/\\bCOUNTY\\b/g, ' ')
      .replace(/\\bPARISH\\b/g, ' ')
      .replace(/\\bVILLAGE\\b/g, ' ')
      .replace(/\\bCELL\\b/g, ' ')
      .replace(/\\bWARD\\b/g, ' ')
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim()
      .replace(/\\s+/g, ' ');
  }
  async function waitAndSelectChosen(selectName, rawTargetText, timeoutMs = 10000) {
    if (!rawTargetText || !String(rawTargetText).trim()) return true;
    const target = normalizeLocation(rawTargetText);
    if (!target) return true;
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const sel = document.querySelector('select[name="' + selectName + '"]');
      if (sel && sel.options.length > 1) {
        const options = Array.from(sel.options).map(function (option) {
          return { option: option, normalized: normalizeLocation(option.text) };
        }).filter(function (item) { return item.normalized; });
        let match = options.find(function (item) { return item.normalized === target; });
        if (!match) {
          match = options.find(function (item) {
            return (' ' + item.normalized + ' ').indexOf(' ' + target + ' ') !== -1
              || (' ' + target + ' ').indexOf(' ' + item.normalized + ' ') !== -1;
          });
        }
        if (!match) return false;
        sel.value = match.option.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        if (window.jQuery) window.jQuery(sel).trigger('chosen:updated').trigger('change');
        return true;
      }
      await new Promise(function (resolve) { setTimeout(resolve, 300); });
    }
    return false;
  }
  async function selectCascadeAsync() {
    const levels = [
      ['district_id', data.district],
      ['county_id', data.county],
      ['subcounty_id', data.subCounty],
      ['parish_id', data.parish],
      ['r_fld[village_id]', data.village]
    ];
    for (const level of levels) {
      if (!await waitAndSelectChosen(level[0], level[1])) return false;
    }
    return true;
  }
  function showCompletionToast() {
    const toast = document.createElement('div');
    toast.textContent = 'DMIS Beneficiary Form Auto-Filled!';
    toast.style.cssText = 'position:fixed;z-index:2147483647;top:20px;right:20px;padding:14px 20px;background:#15803d;color:white;border-radius:10px;font:600 14px system-ui;box-shadow:0 8px 30px #0003';
    document.body.appendChild(toast);
    setTimeout(function () { toast.remove(); }, 4200);
  }
  function attachPhotoToFileInput(base64DataUrl) {
    if (!base64DataUrl) return;
    try {
      const fileInput = document.querySelector('input[type="file"][name="documents[passport_photograph][disability]"]');
      if (!fileInput) return;
      const parts = base64DataUrl.split(',');
      const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
      const binary = atob(parts[1]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const file = new File([bytes], 'beneficiary-portrait.jpg', { type: mime });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      fileInput.files = transfer.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (error) { console.warn('DMIS photo attachment was skipped.', error); }
  }
  setChosenByValue('r_fld[stp_financial_year_id]', data.financialYear);
  setChosenByValue('r_fld[stp_quarter_id]', data.quarter);
  setInput('r_fld[surname]', data.surname);
  setInput('r_fld[given_name]', data.givenName);
  setInput('r_fld[other_name]', data.otherNames);
  clickRadio('r_fld[caretaking]', data.caretaking);
  clickRadio('pwd_when_born', data.knowWhenBorn);
  clickRadio('r_fld[services]', '0');
  clickRadio('r_fld[support]', '1');
  clickRadio('r_fld[disability_type_id]', data.disabilityTypeId);
  if (data.disabilityTypeId) {
    setTimeout(function () {
      clickCheckboxes('pwd_disability_cause[stp_disability_cause_id][]', data.disabilityCauses);
      clickRadio('r_fld[disability_severity_id]', data.disabilitySeverityId);
      setInput('r_fld[limitation]', data.functionalLimitation);
      setInput('r_fld[other_disability]', data.otherDisability);
    }, 1500);
  }
  setTimeout(function () {
    setInput('r_fld[dob]', data.dateOfBirth);
    clickRadio('r_fld[sex]', data.sex);
    setInput('r_fld[nin]', data.nin);
    setInput('contact_info[pri_telephone]', data.primaryPhone);
    setInput('contact_info[sec_telephone]', data.secondaryPhone);
    setInput('contact_info[email]', data.email);
    setInput('contact_info[po_box]', data.poBox);
    setInput('r_fld[address]', data.address);
    setChosenByText('r_fld[education_level_id]', data.educationLevel);
    setInput('r_fld[education_comment]', data.educationComment);
    setInput('r_fld[household_size]', data.householdSize);
    clickRadio('r_fld[lives_in_slums]', data.livesInSlums);
    clickRadio('r_fld[hiv_status]', data.hivStatus);
    clickRadio('r_fld[is_single_parent]', data.isSingleParent);
    attachPhotoToFileInput(data.croppedPhoto);
  }, 500);
  Promise.all([
    selectCascadeAsync(),
    new Promise(function (resolve) { setTimeout(resolve, 4000); })
  ]).then(showCompletionToast);
})();`
}

function SectionHeading({ icon, title, caption }: { icon: ReactNode; title: string; caption?: string }) {
  return <div className="section-heading"><span className="section-icon">{icon}</span><div><h2>{title}</h2>{caption && <p>{caption}</p>}</div></div>
}

export default function App() {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') ?? '')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [bootVisible, setBootVisible] = useState(true)
  const [bootLeaving, setBootLeaving] = useState(false)
  const [draggingFiles, setDraggingFiles] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [keyDraft, setKeyDraft] = useState(apiKey)
  const [files, setFiles] = useState<QueueFile[]>([])
  const [targetName, setTargetName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<ExtractedFields>(emptyFields)
  const [faceCrop, setFaceCrop] = useState<FaceCrop | null>(null)
  const [photo, setPhoto] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [script, setScript] = useState('')
  const [scriptData, setScriptData] = useState<DmisData | null>(null)
  const [financialYear, setFinancialYear] = useState('8')
  const [quarter, setQuarter] = useState('2')
  const [caretaking, setCaretaking] = useState('1')
  const [copied, setCopied] = useState(false)
  const [adjustCrop, setAdjustCrop] = useState(false)
  const [cropDraft, setCropDraft] = useState<FaceCrop | null>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const portraitRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let exitTimer = 0
    const frame = window.requestAnimationFrame(() => {
      setBootLeaving(true)
      exitTimer = window.setTimeout(() => setBootVisible(false), 420)
    })
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(exitTimer)
    }
  }, [])

  const bookmarklet = useMemo(() => script ? `javascript:${encodeURIComponent(script)}` : '', [script])
  const imageFiles = useMemo(() => files.filter((file) => file.preview), [files])
  const foundCount = Object.values(fields).filter((value) => Array.isArray(value) ? value.length > 0 : Boolean(value)).length

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!selected.length) return
    try {
      const prepared = await Promise.all(selected.map(async (file): Promise<QueueFile> => {
        if (file.type.startsWith('image/')) {
          const compressed = await compressImage(file)
          return { id: crypto.randomUUID(), file, mimeType: 'image/jpeg', base64: compressed.base64, preview: compressed.dataUrl }
        }
        if (file.type === 'application/pdf') {
          return { id: crypto.randomUUID(), file, mimeType: file.type, base64: bytesToBase64(await file.arrayBuffer()) }
        }
        throw new Error(`"${file.name}" is not a supported image or PDF.`)
      }))
      setFiles((current) => [...current, ...prepared])
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The selected file could not be prepared.')
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setDraggingFiles(false)
    if (!uploadRef.current || !event.dataTransfer.files.length) return
    const transfer = new DataTransfer()
    Array.from(event.dataTransfer.files).forEach((file) => transfer.items.add(file))
    uploadRef.current.files = transfer.files
    uploadRef.current.dispatchEvent(new Event('change', { bubbles: true }))
  }

  async function runScan() {
    if (!files.length) { setError('Please take a photo or upload at least one ID image or PDF.'); return }
    if (!apiKey.trim()) { setError('Please enter your Gemini API key in Settings before scanning.'); setSettingsOpen(true); setKeyDraft(apiKey); return }
    setLoading(true)
    setError('')
    try {
      const ai = new GoogleGenAI({ apiKey: apiKey.trim() })
      const contentParts = [
        { text: `${promptText}\nFor faceCrop.imageIndex, count only uploaded image files in their attachment order; ignore PDFs. Index 0 is the first uploaded image.\nTarget Person Name: ${targetName.trim() || 'Not specified'}` },
        ...files.map(({ mimeType, base64 }) => ({ inlineData: { mimeType, data: base64 } })),
      ]
      const result = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [{ role: 'user', parts: contentParts }],
        config: { responseMimeType: 'application/json', responseSchema },
      })
      const text = result.text
      if (!text) throw new Error('Gemini returned an empty response. Please try again with a clearer image.')
      const parsed = JSON.parse(text) as ExtractedFields & { faceCrop: FaceCrop }
      const { faceCrop: parsedFaceCrop, ...extractedFields } = parsed
      const nextFields = { ...emptyFields, ...extractedFields }
      setFields(nextFields)
      setFaceCrop(parsedFaceCrop ?? null)
      setCropDraft(parsedFaceCrop ?? null)
      let nextPhoto = ''
      const crop = parsedFaceCrop
      if (crop && Number.isInteger(crop.imageIndex) && crop.imageIndex >= 0 && crop.imageIndex < imageFiles.length
        && crop.xmin >= 0 && crop.ymin >= 0 && crop.xmax <= 1000 && crop.ymax <= 1000
        && crop.xmax > crop.xmin && crop.ymax > crop.ymin && imageFiles[crop.imageIndex].preview) {
        nextPhoto = await cropPortrait(imageFiles[crop.imageIndex].preview!, crop)
      }
      setPhoto(nextPhoto)
      if (!Object.values(nextFields).some(Boolean)) {
        setError('We couldn’t read any fields from these documents. Try a sharper, well-lit photo with the full ID in frame, or enter details manually.')
      } else {
        setReviewing(true)
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setError(message || 'The scan could not be completed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  function updateField(key: keyof ExtractedFields, value: string) {
    if (key === 'disabilityCauses') {
      setFields((current) => ({
        ...current,
        disabilityCauses: value.split(',').map((cause) => cause.trim()).filter(Boolean),
      }))
      return
    }
    setFields((current) => ({ ...current, [key]: value }))
  }

  async function setManualPortrait(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const compressed = await compressImage(file)
      setPhoto(compressed.dataUrl)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The portrait photo could not be loaded.')
    }
  }

  async function applyCrop() {
    if (!cropDraft || cropDraft.imageIndex < 0 || cropDraft.imageIndex >= imageFiles.length || !imageFiles[cropDraft.imageIndex].preview) return
    try {
      setPhoto(await cropPortrait(imageFiles[cropDraft.imageIndex].preview!, cropDraft))
      setFaceCrop(cropDraft)
      setAdjustCrop(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not adjust the portrait crop.')
    }
  }

  function approve() {
    const data: DmisData = {
      ...fields, financialYear, quarter, caretaking, knowWhenBorn: fields.dateOfBirth ? '1' : '0', croppedPhoto: photo,
    }
    setScriptData(data)
    setScript(createDmisScript(data))
    setCopied(false)
  }

  async function copyScript() {
    if (!script) return
    try {
      await navigator.clipboard.writeText(script)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setError('Clipboard access was blocked. Select and copy the script manually.')
    }
  }

  function startOver() {
    setReviewing(false)
    setScript('')
    setScriptData(null)
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); startOver() }}>
          <span className="brand-mark"><Fingerprint size={22} strokeWidth={2.2} /></span>
          <span className="brand-name">DMIS<span>SCAN</span></span>
        </a>
        <div className="topbar-right">
          <nav className="top-nav" aria-label="Registration workflow">
            <span className={!reviewing && !script ? 'active' : ''}><i>01</i> Capture</span>
            <span className={reviewing && !script ? 'active' : ''}><i>02</i> Review</span>
            <span className={script ? 'active' : ''}><i>03</i> Prepare</span>
          </nav>
          <span className="privacy-chip"><ShieldCheck size={14} /> Private by design</span>
          <button className="theme-button" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`${theme === 'light' ? 'Dark' : 'Light'} mode`} onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}>
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <button className={`key-button ${apiKey ? 'has-key' : ''}`} onClick={() => { setKeyDraft(apiKey); setSettingsOpen(true) }}>
            <span className="key-status-dot" />{apiKey ? 'Key Saved' : 'Set API Key'}<Settings2 size={15} />
          </button>
        </div>
      </header>

      <main className="main-content">
        {!reviewing && !script ? (
          <>
            <section className="intro">
              <div className="eyebrow"><span className="eyebrow-dot" /> MGLSD · BENEFICIARY REGISTRATION</div>
              <h1>Every detail,<br /><span>in the right place.</span></h1>
              <p className="intro-copy">A secure workspace for preparing beneficiary records. Capture the documents, verify every field, then continue on DMIS.</p>
            </section>

            {error && <div className="error-banner" role="alert"><CircleHelp size={18} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={17} /></button></div>}

            <div className="capture-workspace">
            <section className={`capture-card ${draggingFiles ? 'drag-active' : ''}`} onDragEnter={(event) => { event.preventDefault(); setDraggingFiles(true) }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { if (event.currentTarget === event.target) setDraggingFiles(false) }} onDrop={handleDrop}>
              <div className="card-topline"><span className="step-pill">01 <span>·</span> DOCUMENTS</span><span className="optional-note">ID front + back · PDF supported</span></div>
              <div className="upload-art"><div className="upload-orbit orbit-one" /><div className="upload-orbit orbit-two" /><div className="id-card-art"><div className="id-card-head"><span className="id-emblem"><Fingerprint size={20} /></span><span className="id-mini-lines"><i /><i /></span></div><div className="id-card-content"><span className="id-photo-placeholder"><UserRound size={25} /></span><span className="id-info-lines"><i /><i /><i /><i /></span></div><span className="id-card-chip" /></div><span className="sparkle sparkle-a"><Sparkles size={16} /></span><span className="sparkle sparkle-b"><Sparkles size={12} /></span></div>
              <h2>Add identity documents</h2>
              <p className="capture-description">Upload clear photos of both sides of the ID, or add a PDF. Your images stay on this device until you choose to scan.</p>
              <div className="upload-actions">
                <button className="button button-primary" onClick={() => cameraRef.current?.click()}><ScanLine size={17} /> Capture ID photos</button>
                <button className="button button-secondary" onClick={() => uploadRef.current?.click()}><Upload size={17} /> Choose files</button>
              </div>
              <p className="drop-hint">or drop ID photos and PDFs here</p>
              <input ref={cameraRef} className="visually-hidden" type="file" accept="image/*" capture="environment" multiple onChange={addFiles} />
              <input ref={uploadRef} className="visually-hidden" type="file" accept="image/*,application/pdf" multiple onChange={addFiles} />
              <div className="supported-files"><LockKeyhole size={13} /> JPG, PNG or PDF</div>
              {files.length > 0 && <div className="queue-area">
                <div className="queue-label"><span>Documents in this scan <b>{files.length}</b></span><button className="text-button" onClick={() => setFiles([])}>Remove all</button></div>
                <div className="file-list">{files.map((item) => <div className="file-chip" key={item.id}>
                  {item.preview ? <img src={item.preview} alt="" /> : <span className="pdf-thumb"><FileText size={17} /></span>}
                  <span className="file-name" title={item.file.name}>{item.file.name}</span>
                  <span className={`file-kind ${item.preview ? 'photo-kind' : ''}`}>{item.preview ? 'PHOTO' : 'PDF'}</span>
                  <span className="file-size">{(item.file.size / 1024 / 1024).toFixed(1)} MB</span>
                  <button aria-label={`Remove ${item.file.name}`} onClick={() => setFiles((current) => current.filter((file) => file.id !== item.id))}><X size={15} /></button>
                </div>)}</div>
              </div>}
            </section>

            <aside className="capture-sidebar">
            <section className="target-card">
              <label htmlFor="target-name"><span className="target-icon"><UserRound size={17} /></span><span><b>Target person name</b><small>Optional — use if the document has multiple people</small></span><span className="optional-tag">OPTIONAL</span></label>
              <input id="target-name" value={targetName} onChange={(event) => setTargetName(event.target.value)} placeholder="e.g. Amina Nakato" />
            </section>

            <button className="button button-scan" onClick={runScan} disabled={loading}>
              {loading ? <><LoaderCircle className="spin" size={18} /> Scanning documents…</> : <><Sparkles size={18} /> Review extracted details <ArrowRight size={17} /></>}
            </button>
            <p className="scan-footnote"><LockKeyhole size={13} /> Your API key is stored locally. Document data is sent directly to Google Gemini for extraction.</p>
            {loading && <div className="processing-card" role="status" aria-live="polite">
              <div className="processing-visual"><div className="processing-document"><FileText size={27} /><i /><i /><i /><span /></div><div className="processing-orbit" /></div>
              <div><span className="processing-kicker"><span /> SECURE DOCUMENT REVIEW</span><b>Reading your documents</b><p>Gemini is reviewing the attached pages and matching the selected beneficiary. Keep this screen open.</p></div>
            </div>}

            <section className="how-it-works">
              <div className="how-heading"><span>YOUR WORKFLOW</span><ChevronDown size={16} /></div>
              <div className="how-steps"><div><span className="how-number">1</span><span><b>Capture</b><small>ID or supporting PDF</small></span></div><ArrowRight size={15} /><div><span className="how-number">2</span><span><b>Verify</b><small>Review every detail</small></span></div><ArrowRight size={15} /><div><span className="how-number">3</span><span><b>Continue</b><small>Autofill on DMIS</small></span></div></div>
            </section>
            <div className="privacy-note"><ShieldCheck size={17} /><span><b>Private by design</b><small>Files are prepared in this browser and sent directly to Google Gemini for extraction.</small></span></div>
            </aside>
            </div>
          </>
        ) : script ? (
          <section className="result-page">
            <button className="back-link" onClick={startOver}><ArrowLeft size={16} /> Back to review</button>
            <div className="result-hero-icon"><BadgeCheck size={30} /></div>
            <div className="eyebrow centered-eyebrow"><span className="eyebrow-dot" /> READY FOR DMIS</div>
            <h1 className="result-title">Prepared for <span>your review.</span></h1>
            <p className="result-copy">Your approved details are ready to autofill on DMIS. This tool prepares the script; it does not submit the registration.</p>
            {error && <div className="error-banner" role="alert"><CircleHelp size={18} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={17} /></button></div>}
            <div className="result-grid">
            <div className="script-card">
              <div className="script-card-head"><div><span className="script-dot" /><b>DMIS Auto-Fill Script</b><small>Runs only on the page where you activate it</small></div><span className="script-js">JAVASCRIPT</span></div>
              <pre>{script}</pre>
              <div className="script-actions"><button className={`button ${copied ? 'button-copied' : 'button-primary'}`} onClick={copyScript}>{copied ? <Check size={17} /> : <Clipboard size={17} />}{copied ? 'Copied' : 'Copy script'}</button><a className="button button-secondary bookmarklet" href={bookmarklet} onClick={(event) => event.preventDefault()} draggable="true" title="Drag this link to your bookmarks bar"><ArrowDownToLine size={17} /> Drag bookmarklet</a></div>
              <p className="bookmarklet-note"><LockKeyhole size={13} /> Drag the bookmarklet to your bookmarks bar. Click it while on <strong>dmis.mglsd.go.ug</strong>.</p>
            </div>
            <aside className="result-guide">
              <span className="guide-kicker">NEXT STEPS</span>
              <h2>Complete the record on DMIS</h2>
              <p>Your data stays in your browser until you run the prepared script on the DMIS form.</p>
              <ol>
                <li><i>1</i><span><b>Copy or save</b><small>Copy the script, or drag the bookmarklet to your bookmarks bar.</small></span></li>
                <li><i>2</i><span><b>Open the beneficiary form</b><small>Sign in to DMIS and navigate to the registration form.</small></span></li>
                <li><i>3</i><span><b>Run and review</b><small>Activate the bookmarklet, verify every field, then submit on DMIS.</small></span></li>
              </ol>
              <div className="guide-caution"><ShieldCheck size={16} /><span>Nothing is submitted by DMIS Scanner. Review the completed DMIS form before submitting.</span></div>
            </aside>
            </div>
            <div className="next-card"><div className="next-card-icon"><CheckCircle2 size={19} /></div><div><b>Ready to complete registration?</b><p>Go to your DMIS beneficiary form and run the script to fill in the approved details.</p></div><a href="https://dmis.mglsd.go.ug" target="_blank" rel="noreferrer">Open DMIS <ArrowRight size={15} /></a></div>
            <div className="review-summary"><span><UserRound size={15} /> {scriptData?.givenName || scriptData?.surname ? `${scriptData.givenName} ${scriptData.surname}`.trim() : 'Beneficiary details'}</span><span>{foundCount} fields reviewed</span></div>
          </section>
        ) : (
          <section className="review-page">
            <button className="back-link" onClick={startOver}><ArrowLeft size={16} /> Back to documents</button>
            <div className="review-intro">
              <div className="eyebrow"><span className="eyebrow-dot" /> STEP 02 · REVIEW & APPROVE</div>
              <h1>Verify the <span>record.</span></h1>
              <p>Compare the extracted details with the source documents. Add or correct anything missing before preparing the DMIS form.</p>
            </div>
            {error && <div className="error-banner" role="alert"><CircleHelp size={18} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={17} /></button></div>}
            <section className="identity-summary">
              <div className="identity-avatar"><UserRound size={23} /></div>
              <div className="identity-person"><span>BENEFICIARY RECORD</span><b>{[fields.givenName, fields.otherNames, fields.surname].filter(Boolean).join(' ') || 'Name not found — enter manually'}</b><small>{fields.surname || fields.givenName ? 'Identity details extracted · verify against source' : 'Identity details need manual review'}</small></div>
              <div className={`identity-nin ${fields.nin ? 'identity-nin-found' : ''}`}><Fingerprint size={17} /><span><small>NATIONAL ID NUMBER</small><b>{fields.nin || 'Not found'}</b></span><i>{fields.nin ? 'EXTRACTED' : 'REVIEW'}</i></div>
            </section>
            <div className="portrait-card">
              <div className="portrait-card-heading"><div><span className="portrait-icon"><UserRound size={17} /></span><span><b>ID portrait</b><small>Attach to the beneficiary record</small></span></div><span className={`portrait-status ${photo ? 'photo-ready' : ''}`}><span />{photo ? 'Photo ready' : 'No photo found'}</span></div>
              <div className="portrait-content">{photo ? <img className="portrait-image" src={photo} alt="Cropped ID portrait" /> : <div className="portrait-empty"><ImagePlus size={25} /><span>No portrait available</span></div>}
                <div className="portrait-buttons">{photo && <a className="mini-action" href={photo} download="beneficiary-portrait.jpg"><ArrowDownToLine size={15} /> Download photo</a>}
                  <button className="mini-action" onClick={() => portraitRef.current?.click()}><Upload size={15} /> {photo ? 'Replace' : 'Upload portrait'}</button>
                  {faceCrop && imageFiles[faceCrop.imageIndex]?.preview && <button className="mini-action" onClick={() => { setCropDraft({ ...faceCrop }); setAdjustCrop((value) => !value) }}><Settings2 size={15} /> Adjust crop</button>}
                  {photo && <button className="mini-action danger-action" onClick={() => setPhoto('')}><X size={15} /> Clear</button>}
                </div>
                <input ref={portraitRef} className="visually-hidden" type="file" accept="image/*" onChange={setManualPortrait} />
              </div>
              {adjustCrop && cropDraft && imageFiles[cropDraft.imageIndex]?.preview && <div className="crop-adjust"><p>Adjust the portrait area on the original ID photo</p>{([
                ['xmin', 'Left edge'], ['ymin', 'Top edge'], ['xmax', 'Right edge'], ['ymax', 'Bottom edge'],
              ] as const).map(([key, label]) => <label className="range-field" key={key}><span>{label}</span><input type="range" min="0" max="1000" value={cropDraft[key]} onChange={(event) => setCropDraft((current) => current ? { ...current, [key]: Number(event.target.value) } : current)} /></label>)}<button className="button button-primary crop-apply" onClick={applyCrop}>Apply crop</button></div>}
            </div>
            <div className="review-progress"><div><span>EXTRACTED DETAILS</span><b>{foundCount} <i>/ {totalFieldCount} found</i></b></div><span className="progress-track"><i style={{ width: `${Math.min(100, foundCount / totalFieldCount * 100)}%` }} /></span></div>
            {fieldGroups.map((group) => <section className="form-section" key={group.title}>
              <SectionHeading icon={group.title.startsWith('Part 1A') ? <Fingerprint size={17} /> : group.title.startsWith('Part 2') ? <FileImage size={17} /> : <Clipboard size={17} />} title={group.title} />
              <div className="fields-grid">{group.fields.map(({ key, label, type, optionalWhenMissing }) => {
                const value = fields[key]
                const hasValue = Array.isArray(value) ? value.length > 0 : Boolean(value)
                if (optionalWhenMissing && !hasValue && !(key === 'otherDisability' && fields.disabilityTypeId === '10')) return null
                return <label className={`field ${hasValue ? 'field-filled' : 'field-missing'}`} key={key}>
                  <span>{label}{hasValue && <Check size={13} />}</span>
                  {key === 'sex' ? <select value={fields.sex} onChange={(event) => updateField('sex', event.target.value)}><option value="">Not found — enter manually</option><option value="Male">Male</option><option value="Female">Female</option></select>
                    : key === 'disabilityTypeId' ? <select value={fields.disabilityTypeId} onChange={(event) => updateField(key, event.target.value)}><option value="">Not specified — select manually</option>{disabilityTypeOptions.map(({ value: id, label }) => <option value={id} key={id}>{label}</option>)}</select>
                      : key === 'disabilitySeverityId' ? <select value={fields.disabilitySeverityId} onChange={(event) => updateField(key, event.target.value)}><option value="">Not found — enter manually</option><option value="1">1</option><option value="2">2</option><option value="3">3</option></select>
                        : key === 'disabilityCauses' ? <textarea value={fields.disabilityCauses.join(', ')} onChange={(event) => updateField(key, event.target.value)} placeholder="Not found — enter manually" />
                          : <input type={type ?? 'text'} value={Array.isArray(value) ? value.join(', ') : value} onChange={(event) => updateField(key, event.target.value)} placeholder="Not found — enter manually" />}
                </label>
              })}</div>
            </section>)}
            <section className="form-section admin-section"><SectionHeading icon={<Settings2 size={17} />} title="DMIS registration" caption="Administrative details for this record" /><div className="fields-grid admin-grid">
              <label className="field"><span>Financial year</span><select value={financialYear} onChange={(event) => setFinancialYear(event.target.value)}><option value="8">FY2026/2027</option><option value="7">FY2025/2026</option><option value="6">FY/2024/2025</option></select></label>
              <label className="field"><span>Quarter</span><select value={quarter} onChange={(event) => setQuarter(event.target.value)}><option value="1">Quarter 1</option><option value="2">Quarter 2</option><option value="3">Quarter 3</option><option value="4">Quarter 4</option></select></label>
              <label className="field field-wide"><span>Beneficiary / caretaker status</span><select value={caretaking} onChange={(event) => setCaretaking(event.target.value)}><option value="1">Beneficiary</option><option value="3">Beneficiary with Caretaker</option><option value="2">Is Caretaker who is Not a Beneficiary</option><option value="4">Is Caretaker who is a Beneficiary</option></select></label>
              <div className="field field-wide readonly-field"><span>Know when born?</span><div>{fields.dateOfBirth ? 'Yes — date of birth provided' : 'No — date of birth not provided'} <span className="auto-tag">AUTO</span></div></div>
            </div></section>
            <div className="approve-wrap"><button className="button button-scan approve-button" onClick={approve}><CheckCircle2 size={18} /> Approve & Generate DMIS Script <ArrowRight size={17} /></button><p><LockKeyhole size={13} /> This creates a local script. It does not submit your data.</p></div>
          </section>
        )}
      </main>
      <footer className="footer"><div className="footer-brand"><span className="brand-mark small-mark"><Fingerprint size={17} /></span><span>DMIS SCAN</span></div><span>Made for simpler beneficiary registration</span><span className="footer-privacy"><ShieldCheck size={14} /> Your data stays yours</span></footer>

      {bootVisible && <div className={`boot-screen ${bootLeaving ? 'boot-leaving' : ''}`} aria-hidden="true">
        <div className="boot-content">
          <div className="boot-emblem"><span className="boot-ring" /><Fingerprint size={54} strokeWidth={1.35} /><i className="boot-scanline" /></div>
          <span className="boot-wordmark">DMIS <b>SCANNER</b></span>
          <span className="boot-caption">BENEFICIARY REGISTRATION WORKSPACE</span>
          <span className="boot-loader"><i /><i /><i /></span>
          <span className="boot-status">Preparing your workspace...</span>
        </div>
      </div>}

      {settingsOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}><section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <button className="modal-close" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><X size={19} /></button>
        <span className="modal-icon"><LockKeyhole size={22} /></span><div className="eyebrow"><span className="eyebrow-dot" /> PRIVATE CONNECTION</div>
        <h2 id="settings-title">Connect your Gemini key</h2><p>Your key is saved only in this browser’s local storage and sent directly from your device to Google when scanning.</p>
        <label className="modal-label" htmlFor="api-key">Gemini API key</label><input id="api-key" className="api-input" type="password" autoComplete="off" placeholder="Paste your API key" value={keyDraft} onChange={(event) => setKeyDraft(event.target.value)} />
        <a className="get-key-link" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a Gemini API key <ArrowRight size={14} /></a>
        <div className="modal-actions">{apiKey && <button className="text-button remove-key" onClick={() => { localStorage.removeItem('gemini_api_key'); setApiKey(''); setKeyDraft(''); setSettingsOpen(false) }}>Remove key</button>}<button className="button button-primary" onClick={() => { const clean = keyDraft.trim(); if (!clean) { setError('Please enter a Gemini API key before saving.'); return } localStorage.setItem('gemini_api_key', clean); setApiKey(clean); setSettingsOpen(false); setError('') }}><Check size={16} /> Save key</button></div>
        <div className="modal-security"><ShieldCheck size={15} /> Never shared with this app’s server. There is no server.</div>
      </section></div>}
    </div>
  )
}
