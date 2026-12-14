import {
  IconAmbulance,
  IconBed,
  IconBuildingWarehouse,
  IconCalculator,
  IconCash,
  IconChartBar,
  IconCreditCard,
  IconDesk,
  IconFirstAidKit,
  IconFolders,
  IconHeartbeat,
  IconMicroscope,
  IconNurse,
  IconPill,
  IconScan,
  IconSettings,
  IconShoppingCart,
  IconStethoscope,
  IconSun,
  IconTestPipe,
  IconUserCircle,
  type Icon,
} from '@tabler/icons-react'

/** An icon for a role, picked from words in its name (roles are named by each clinic). */
const ROLE_ICONS: [RegExp, Icon][] = [
  [/admin/i, IconSettings],
  [/pharm|chemist|dispens/i, IconPill],
  [/central store|store/i, IconBuildingWarehouse],
  [/purchase/i, IconShoppingCart],
  [/nurs/i, IconNurse],
  [/emergency|casualty|accident/i, IconAmbulance],
  [/surgery|\bot\b|theatre/i, IconHeartbeat],
  [/ipd|ward|bed/i, IconBed],
  [/day ?care/i, IconSun],
  [/sample|collection/i, IconTestPipe],
  [/lab|patholog/i, IconMicroscope],
  [/radiolog|x-?ray|imaging|scan/i, IconScan],
  [/mrd|record/i, IconFolders],
  [/credit|panel|tpa|insurance/i, IconCreditCard],
  [/cashier|counter|billing/i, IconCash],
  [/account|finance/i, IconCalculator],
  [/\bmd\b|director|management|report/i, IconChartBar],
  [/doctor|emr|consult|physician/i, IconStethoscope],
  [/front|desk|reception|registration/i, IconDesk],
  [/clinic|medical/i, IconFirstAidKit],
]

/** The icon shown for a role in the role picker. */
export function roleIcon(name: string): Icon {
  return ROLE_ICONS.find(([re]) => re.test(name))?.[1] ?? IconUserCircle
}
