/**
 * The app's icons, all from Lucide (the set Holly Tracks uses), under stable local names so a
 * screen never depends on the library's naming.
 */
import type { LucideIcon, LucideProps } from "lucide-react";
import {
  AudioLines as LucideAudioLines,
  BookOpenText as LucideBookOpenText,
  Calendar as LucideCalendar,
  CaptionsOff as LucideCaptionsOff,
  ChartColumn as LucideChartColumn,
  Check as LucideCheck,
  ChevronDown as LucideChevronDown,
  ChevronLeft as LucideChevronLeft,
  ChevronRight as LucideChevronRight,
  ChevronUp as LucideChevronUp,
  CircleAlert as LucideCircleAlert,
  Cloud as LucideCloud,
  CloudCheck as LucideCloudCheck,
  CloudOff as LucideCloudOff,
  Copy as LucideCopy,
  Download as LucideDownload,
  Eye as LucideEye,
  Flag as LucideFlag,
  Globe as LucideGlobe,
  GripVertical as LucideGripVertical,
  Image as LucideImage,
  Info as LucideInfo,
  Keyboard as LucideKeyboard,
  Library as LucideLibrary,
  List as LucideList,
  ListMusic as LucideListMusic,
  ListOrdered as LucideListOrdered,
  Lock as LucideLock,
  LockOpen as LucideLockOpen,
  LogOut as LucideLogOut,
  MessageSquare as LucideMessageSquare,
  Minus as LucideMinus,
  Monitor as LucideMonitor,
  Moon as LucideMoon,
  Music as LucideMusic,
  Palette as LucidePalette,
  Pause as LucidePause,
  Pencil as LucidePencil,
  Play as LucidePlay,
  Plus as LucidePlus,
  Presentation as LucidePresentation,
  QrCode as LucideQrCode,
  Radio as LucideRadio,
  Redo2 as LucideRedo2,
  RefreshCw as LucideRefreshCw,
  RotateCcw as LucideRotateCcw,
  Search as LucideSearch,
  Send as LucideSend,
  SeparatorHorizontal as LucideSeparatorHorizontal,
  Settings as LucideSettings,
  Smartphone as LucideSmartphone,
  Square as LucideSquare,
  Sun as LucideSun,
  TextAlignStart as LucideTextAlignStart,
  TextCursorInput as LucideTextCursorInput,
  Timer as LucideTimer,
  Trash2 as LucideTrash2,
  TriangleAlert as LucideTriangleAlert,
  Undo2 as LucideUndo2,
  Upload as LucideUpload,
  X as LucideX,
} from "lucide-react";

export type IconProps = Omit<LucideProps, "ref">;

function icon(Glyph: LucideIcon, extra: IconProps = {}) {
  return function Icon(props: IconProps) {
    return <Glyph size={16} aria-hidden="true" focusable="false" {...extra} {...props} />;
  };
}

export const IconSearch = icon(LucideSearch);
export const IconPlus = icon(LucidePlus);
export const IconClose = icon(LucideX);
export const IconPhone = icon(LucideSmartphone);
export const IconQrCode = icon(LucideQrCode);
export const IconUp = icon(LucideChevronUp);
export const IconDown = icon(LucideChevronDown);
export const IconTrash = icon(LucideTrash2);
export const IconCopy = icon(LucideCopy);
export const IconUndo = icon(LucideUndo2);
export const IconRedo = icon(LucideRedo2);
export const IconGrip = icon(LucideGripVertical);
export const IconEdit = icon(LucidePencil);
export const IconMonitor = icon(LucideMonitor);
export const IconLock = icon(LucideLock);
export const IconUnlock = icon(LucideLockOpen);
export const IconMusic = icon(LucideMusic);
export const IconBook = icon(LucideBookOpenText);
export const IconImage = icon(LucideImage);
export const IconText = icon(LucideTextAlignStart);
export const IconTimer = icon(LucideTimer);
export const IconHeading = icon(LucideFlag);
export const IconPlay = icon(LucidePlay, { fill: "currentColor" });
export const IconPause = icon(LucidePause, { fill: "currentColor" });
export const IconReset = icon(LucideRotateCcw);
export const IconLeft = icon(LucideChevronLeft);
export const IconRight = icon(LucideChevronRight);
export const IconWave = icon(LucideAudioLines);
export const IconLibrary = icon(LucideLibrary);
export const IconCloud = icon(LucideCloud);
export const IconGlobe = icon(LucideGlobe);
export const IconDownload = icon(LucideDownload);
export const IconCheck = icon(LucideCheck);
export const IconInfo = icon(LucideInfo);
export const IconWarning = icon(LucideTriangleAlert);
export const IconError = icon(LucideCircleAlert);
export const IconPalette = icon(LucidePalette);
export const IconUpload = icon(LucideUpload);
export const IconSend = icon(LucideSend);
export const IconSync = icon(LucideRefreshCw);
export const IconSettings = icon(LucideSettings);
export const IconList = icon(LucideList);
export const IconCalendar = icon(LucideCalendar);
export const IconSplit = icon(LucideSeparatorHorizontal);
export const IconReport = icon(LucideChartColumn);
export const IconExit = icon(LucideLogOut);
export const IconSlides = icon(LucidePresentation);
export const IconChat = icon(LucideMessageSquare);
export const IconSun = icon(LucideSun);
export const IconMoon = icon(LucideMoon);
export const IconAlert = icon(LucideTriangleAlert);
export const IconLive = icon(LucideRadio);
export const IconEye = icon(LucideEye);
export const IconService = icon(LucideListMusic);
export const IconOrder = icon(LucideListOrdered);
export const IconSynced = icon(LucideCloudCheck);
export const IconCloudOff = icon(LucideCloudOff);
export const IconNoText = icon(LucideCaptionsOff);
export const IconBlack = icon(LucideSquare);
export const IconKeyboard = icon(LucideKeyboard);
export const IconFixText = icon(LucideTextCursorInput);
export const IconMinus = icon(LucideMinus);
