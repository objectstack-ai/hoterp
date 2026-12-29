import type { MAINTENANCE_REFUSALS as ENGLISH } from '../../posting/maintenance-refusals.js';

/** The refusals of `src/posting/maintenance-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with those of stages 1 and 2. */
export const MAINTENANCE_REFUSALS = {
  MACHINE_INACTIVE: {
    message: '{{machine}} 已停用，不会再有维护工单。请先启用它。',
    reasons: {
      report: { message: '{{machine}} 已停用，不能报障。' },
      reopen: { message: '{{job}} 不能重新打开，因为 {{machine}} 已停用。请先启用它。' },
      standstill: { message: '{{machine}} 已停用，不能登记停机。' },
      reading: { message: '{{machine}} 已停用，不能登记读数。' },
    },
  },
  MACHINE_HAS_JOBS: { message: '{{machine}} 不能停用，因为以下工单还没有完成：{{jobs}}。请先完成或取消它们。' },

  MACHINE_WITHOUT_METER: {
    message: '{{machine}} 没有表计。如果它有表计，请设备主管先在设备上填写表计单位。',
    reasons: { plan: { message: '{{plan}} 不能按运行量到期，因为 {{machine}} 没有表计。请先在设备上填写表计单位。' } },
  },
  METER_UNIT_STAYS: {
    message: '{{machine}} 的表计已有读数，不能更改表计单位。',
    reasons: { plan: { message: '计划 {{plan}} 按 {{machine}} 的表计计算，不能更改表计单位。' } },
  },
  READING_TOO_LOW: { message: '{{machine}} 的表计在 {{other_date}} 已经显示 {{limit}}，{{date}} 的读数 {{value}} 太低。' },
  READING_TOO_HIGH: { message: '{{machine}} 的表计在 {{other_date}} 才显示 {{limit}}，{{date}} 的读数 {{value}} 太高。' },
  READING_TOO_FAST: {
    message: '按 {{date}} 的读数 {{value}}，{{machine}} 从 {{from}} 到 {{to}} 运行了 {{grown}} 小时，而最多只可能有 {{most}} 小时。请检查是否多输了一位数字。',
  },
  READING_STAYS: {
    message: '读数不能修改。请删除这条读数，再重新登记。',
    reasons: {
      job: { message: '这条读数是完成 {{job}} 时填写的，不能在这里修改。设备主管可以在工单上用“更正读数”修改。' },
      replacement: { message: '这条读数是更换表计时登记的，不能修改。请删除它，更换时登记的另一条会一起删除，再重新点“更换表计”。' },
    },
  },
  READING_OF_JOB: { message: '这条读数是完成 {{job}} 时填写的，不能删除。设备主管可以在工单上用“更正读数”修改。' },
  READING_NOT_BACK: {
    message: '这条读数是完成工单时填写的，不能恢复。请重新完成工单并填写新读数。',
    reasons: {
      replacement: { message: '这条读数是更换表计时登记的，不能恢复。请重新点“更换表计”。' },
      unit: { message: '这台设备的表计单位已经改变，这条读数不能恢复。请登记新读数。' },
    },
  },
  METER_REPLACED_ALREADY: {
    message: '{{person}} 已在 {{at}} 用同样的两个数字更换了 {{machine}} 的表计，之后还没有新读数，所以不再更换一次。如果那次更换有误，请删除它的两条读数中的一条，另一条会一起删除。',
    reasons: { by_nobody: { message: '{{machine}} 的表计已在 {{at}} 用同样的两个数字更换过，之后还没有新读数，所以不再更换一次。如果那次更换有误，请删除它的两条读数中的一条，另一条会一起删除。' } },
  },
  METER_READ_SINCE: { message: '这两条读数是 {{machine}} 更换表计时登记的，之后新表计已有读数。请先删除之后的读数。' },
  JOB_HAS_NO_READING: { message: '{{job}} 还没有完成，或者完成时没有填写读数，没有可以更正的内容。' },

  FIRST_RUN_MISSING: { message: '{{machine}} 的表计还没有读数。请先登记读数，或填写 {{plan}} 首次到期的运行量。' },
  FIRST_DATE_MISSING: { message: '{{plan}} 按时间到期。请填写新计划的首次到期日。' },

  PLAN_TOO_LONG: {
    message: '{{plan}} 已有 100 个步骤，一个计划最多 100 个。',
    reasons: { parts: { message: '{{plan}} 已有 50 种备件，一个计划最多 50 种。' } },
  },
  TOO_MANY_MACHINES: { message: '{{plan}} 共有 {{lines}} 个步骤和备件，一次最多复制到 {{most}} 台设备。请先复制到这些设备，再复制到其余设备。' },

  PLAN_INACTIVE: { message: '{{plan}} 已停用，不会生成工单。请先启用计划。' },
  PLAN_HAS_JOB: {
    message: '{{machine}} 的 {{plan}} 已有一张未完成的工单：{{job}}，到期日 {{due_on}}。',
    reasons: { run: { message: '{{machine}} 的 {{plan}} 已有一张未完成的工单：{{job}}，到期运行量 {{due_run}}。' } },
  },
  PLAN_NOT_DUE: {
    message: '{{machine}} 的 {{plan}} 下次到期日是 {{due_on}}，现在还不生成工单。',
    reasons: { run: { message: '{{machine}} 的 {{plan}} 下次到期运行量是 {{due_run}}，现在还不生成工单。' } },
  },
  PLAN_KEEPS_JOBS: { message: '{{plan}} 已有工单，不能删除。请停用它。' },

  PICTURE_NOT_FOUND: { message: '找不到这张照片，或者它是别人上传的。请重新上传。' },

  JOB_JUST_CLOSED: { message: '{{job}} 刚刚被完成或取消，你的修改没有保存。' },
  JOB_ALREADY_STARTED: { message: '{{job}} 已经开始。' },
  JOB_ALREADY_DONE: { message: '{{job}} 已经完成。' },
  JOB_IS_CANCELLED: { message: '{{job}} 已取消。设备主管可以重新打开它。' },
  JOB_INCOMPLETE: {
    message: '{{job}} 还不能完成。',
    reasons: {
      result: { message: '请填写这些步骤的结果：{{steps}}。' },
      note: { message: '请在这些步骤上写明处理了什么，或者哪里不合格：{{steps}}。' },
      work_done: { message: '请填写所做的工作。' },
      certificate: { message: '请附上计划要求的证书。' },
      reading: { message: '请填写表计读数，因为计划按表计计算。' },
    },
  },
  DONE_TOO_EARLY: {
    message: '{{job}} 的完成日期不能是 {{date}}，因为同一计划的上一张工单 {{other}} 在 {{other_date}} 完成。',
    reasons: {
      cancelled: { message: '{{job}} 的完成日期不能是 {{date}}，因为同一计划的上一张工单 {{other}} 在 {{other_date}} 取消。' },
      reported: { message: '{{job}} 的完成日期不能是 {{date}}，因为它在 {{other_date}} 才报障。' },
    },
  },
  CANCEL_REASON_MISSING: { message: '请写明为什么取消 {{job}}。' },
  CANCEL_NOT_ALLOWED: { message: '{{job}} 属于计划 {{plan}}，只有设备主管可以取消。' },
  JOB_NOT_CLOSED: { message: '{{job}} 既没有完成也没有取消，不需要重新打开。' },
  PLAN_HAS_LATER_JOB: {
    message: '{{job}} 不能重新打开，因为它的计划已有更晚的工单：{{later}}，到期日 {{due_on}}。',
    reasons: { run: { message: '{{job}} 不能重新打开，因为它的计划已有更晚的工单：{{later}}，到期运行量 {{due_run}}。' } },
  },

  JOB_STAYS: { message: '{{job}} 是设备历史的一部分，不能删除。如果不需要做，请点“取消工单”。' },
  STEP_STAYS: {
    message: '步骤“{{step}}”是工单自带的，不能删除。如果这次不做，请把结果填为“不适用”。',
    reasons: {
      to_repair: { message: '步骤“{{step}}”说明要维修什么，不能删除。' },
      repair: { message: '步骤“{{step}}”已转入维修工单 {{repair}}，不能删除。' },
    },
  },

  TIME_WITHOUT_ANSWER: {
    message: '你填写了开始时间，但没有说明 {{machine}} 已停机。请同时勾选，或把时间留空。',
    reasons: { runs_again: { message: '你填写了时间，但没有说明 {{machine}} 已恢复运行。请同时勾选，或把时间留空。' } },
  },

  COST_NOT_POSSIBLE: {
    message: '外协费用不能小于零。',
    reasons: {
      decimals: { message: '{{cost}} 的小数位太多，{{currency}} 最多 {{decimals}} 位小数。' },
      whole: { message: '{{currency}} 没有小数，不能填写 {{cost}}。' },
      too_high: { message: '{{cost}} 太大，不能作为费用。' },
      two_decimals: { message: '{{cost}} 的小数位太多，最多两位。' },
    },
  },

  STANDSTILL_OVERLAPS: {
    message: '{{machine}} 从 {{from}} 到 {{to}} 已有停机记录，两次停机不能重叠。',
    reasons: { going_on: { message: '{{machine}} 从 {{from}} 起一直停机，两次停机不能重叠。' } },
  },
  STANDSTILL_IN_FUTURE: { message: '{{moment}} 晚于现在。' },
  STANDSTILL_WITHOUT_LENGTH: { message: '{{machine}} 从 {{from}} 开始的停机不能在 {{to}} 结束，结束时间必须晚于开始时间。' },
  STANDS_STILL_ALREADY: { message: '{{machine}} 从 {{from}} 起已经停机。' },
  RUNS_ALREADY: { message: '{{machine}} 没有停机。' },
  RUNS_SINCE_MISSING: { message: '工作在 {{date}} 完成，请填写 {{machine}} 从什么时候起恢复运行。' },

  NOTHING_TO_ASK_FOR: {
    message: '{{job}} 的备件都已经申请过。',
    reasons: { no_parts: { message: '{{job}} 还没有备件。请先添加，再申请。' } },
  },
  PART_ASKED_FOR: {
    message: '第 {{line}} 行：{{item}} 已在 {{document}} 中申请，不能修改。请先从那张草稿中删除它。',
    reasons: { handed_out: { message: '第 {{line}} 行：{{item}} 已随 {{document}} 发出，不能修改。如需更多，请另加一行。' } },
  },
} satisfies Record<keyof typeof ENGLISH, { message: string; reasons?: Record<string, { message: string }> }>;
