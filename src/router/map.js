const RouterMap = [
  // --- UI 配色展示 Demo (临时预览，无需登录) ---
  {
    path: "/demo/ui",
    name: "UiShowcase",
    component: () => import("@/views/Demo/UiShowcase.vue"),
    meta: { title: "UI 配色展示" },
  },

  // --- 日历组件 Demo ---
  {
    path: "/demo/calendar",
    name: "CalendarDemo",
    component: () => import("@/views/Demo/CalendarDemo.vue"),
    meta: { title: "日历组件 Demo" },
  },

  // --- 键盘组件 Demo ---
  {
    path: "/demo/keyboard",
    name: "KeyboardDemo",
    component: () => import("@/views/Demo/KeyboardDemo.vue"),
    meta: { title: "键盘组件 Demo" },
  },

  // --- 卡组织 Icon Demo ---
  {
    path: "/demo/bank-org",
    name: "BankOrgDemo",
    component: () => import("@/views/Demo/BankOrgDemo.vue"),
    meta: { title: "卡组织 Icon Demo" },
  },

  // --- 登录页面 (独立于布局之外，实现全屏展示) ---
  {
    path: "/login",
    name: "Login",
    component: () => import("@/views/Auth/Login.vue"),
    meta: { title: "登录" },
  },

  // --- 注册页面 (独立于布局之外，实现全屏展示) ---
  // {
  //   path: '/register',
  //   name: 'register',
  //   component: () => import('@/views/Auth/register.vue'),
  //   meta: { title: '登录' }
  // },

  // --- 错误页面 ---
  {
    path: "/429",
    name: "Error429",
    component: () => import("@/views/error/429.vue"),
    meta: { title: "请求过于频繁" },
  },

  // --- 公开分享页（无需登录） ---
  {
    path: "/share/diary/detail",
    name: "ShareDetail",
    component: () => import("@/views/Diary/ShareDetail.vue"),
    meta: { title: "分享动态" },
  },

  // --- AI 模型设置（独立路由页：全屏形态天然占历史条目，返回由 vue-router 原生回退到聊天界面） ---
  {
    path: "/ai/model-settings",
    name: "AiModelSettings",
    component: () => import("@/views/AI/ModelSettings.vue"),
    meta: { title: "模型设置", hideTabbar: true },
  },

  {
    path: "/ai/budget-settings",
    name: "AiBudgetSettings",
    component: () => import("@/views/AI/BudgetSettings.vue"),
    meta: { title: "额度与超时", hideTabbar: true },
  },

  {
    path: "/ai/personalization",
    name: "AiPersonalization",
    component: () => import("@/views/AI/Personalization.vue"),
    meta: { title: "AI 个性化", hideTabbar: true },
  },

  // --- 主布局容器 (包含底部 Tabbar 导航) ---
  {
    path: "/",
    component: () => import("../layout/MainLayout.vue"),
    redirect: "/home",
    children: [
      {
        path: "ai",
        name: "AiAssistant",
        component: () => import("@/views/AI/Assistant.vue"),
        meta: { title: "财务助手", hideTabbar: true, chatLayout: true },
      },
      {
        path: "home",
        name: "Home",
        component: () => import("../views/Home/index.vue"),
        meta: { title: "首页" },
      },
      // 账本/金融模块
      {
        path: "finance",
        name: "Finance",
        component: () => import("../views/Finance/index.vue"),
        meta: { title: "账本" },
      },
      {
        path: "finance/add",
        name: "FinanceAdd",
        component: () => import("../views/Finance/account/Add.vue"),
        meta: { title: "新增收支明细", hideTabbar: true },
      },
      {
        path: "finance/quick-add",
        name: "FinanceQuickAdd",
        component: () => import("../views/Finance/account/QuickAdd.vue"),
        meta: { title: "快速登记", hideTabbar: true },
      },
      {
        path: "finance/batch-add",
        name: "FinanceBatchAdd",
        component: () => import("../views/Finance/account/BatchAdd.vue"),
        meta: { title: "批量登记", hideTabbar: true },
      },
      {
        path: "finance/structure",
        name: "FinanceStructure",
        component: () => import("../views/Finance/account/Structure.vue"),
        meta: { title: "系统账户余额", hideTabbar: true },
      },
      {
        path: "finance/balance-flow",
        name: "BalanceFlow",
        component: () => import("../views/Finance/account/BalanceFlow.vue"),
        meta: { title: "余额流水明细", hideTabbar: true },
      },
      {
        path: "finance/assets/register",
        name: "FinanceAssetsRegister",
        component: () => import("../views/Finance/assets/Register.vue"),
        meta: { title: "资产结构登记", hideTabbar: true },
      },
      {
        path: "finance/assets/edit",
        name: "FinanceAssetsEdit",
        component: () => import("../views/Finance/assets/Edit.vue"),
        meta: { title: "编辑资产登记", hideTabbar: true },
      },
      {
        path: "finance/assets/list",
        name: "FinanceAssetsList",
        component: () => import("../views/Finance/assets/List.vue"),
        meta: { title: "资产登记记录", hideTabbar: true },
      },
      {
        path: "finance/assets/trend",
        name: "FinanceAssetsTrend",
        component: () => import("../views/Finance/assets/Trend.vue"),
        meta: { title: "资产走势", hideTabbar: true },
      },
      {
        path: "finance/flow",
        name: "FinanceFlow",
        component: () => import("../views/Finance/flow/List.vue"),
        meta: { title: "流水明细", hideTabbar: true, keepAlive: true },
      },
      {
        path: "finance/flow/calendar",
        name: "FinanceFlowCalendar",
        component: () => import("../views/Finance/flow/Calendar.vue"),
        meta: { title: "每日流水", hideTabbar: true, keepAlive: true },
      },
      {
        path: "finance/flow/:id",
        name: "FinanceFlowDetail",
        component: () => import("../views/Finance/flow/Detail.vue"),
        meta: { title: "收支详情", hideTabbar: true },
      },
      {
        path: "finance/events",
        name: "FinanceEvents",
        component: () => import("../views/Finance/events/Index.vue"),
        meta: { title: "固定事件", hideTabbar: true },
      },
      {
        path: "finance/recurring",
        name: "FinanceRecurring",
        component: () => import("../views/Finance/recurring/List.vue"),
        meta: { title: "固定支出", hideTabbar: true },
      },
      {
        path: "finance/fixed-asset",
        name: "FinanceFixedAsset",
        component: () => import("../views/Finance/fixedAsset/List.vue"),
        meta: { title: "固定资产", hideTabbar: true },
      },
      {
        path: "finance/fixed-asset/recycle",
        name: "FinanceFixedAssetRecycle",
        component: () => import("../views/Finance/fixedAsset/RecycleBin.vue"),
        meta: { title: "回收站", hideTabbar: true },
      },
      {
        path: "finance/fixed-asset/detail/:id",
        name: "FinanceFixedAssetDetail",
        component: () => import("../views/Finance/fixedAsset/Detail.vue"),
        meta: { title: "资产详情", hideTabbar: true },
      },
      {
        path: "finance/fixed-asset/edit/:id",
        name: "FinanceFixedAssetEdit",
        component: () => import("../views/Finance/fixedAsset/Edit.vue"),
        meta: { title: "编辑资产", hideTabbar: true },
      },
      // 财报页面
      {
        path: "finance/report",
        name: "FinanceReport",
        component: () => import("../views/Finance/report/Report.vue"),
        meta: { title: "财务报表", hideTabbar: true },
      },
      {
        path: "finance/report/flow-filter",
        name: "FinanceReportFlowFilter",
        component: () => import("../views/Finance/report/flow/FlowFilter.vue"),
        meta: { title: "流水筛选", hideTabbar: true, keepAlive: true },
      },
      {
        path: "finance/report/stats-overview",
        name: "FinanceReportStatsOverview",
        component: () => import("../views/Finance/report/stats/StatsOverview.vue"),
        meta: { title: "收支总额与结余", hideTabbar: true },
      },
      {
        path: "finance/report/category-ratio",
        name: "FinanceReportCategoryRatio",
        component: () => import("../views/Finance/report/stats/CategoryRatio.vue"),
        meta: { title: "类目消费占比", hideTabbar: true },
      },
      {
        path: "finance/report/monthly-trend",
        name: "FinanceReportMonthlyTrend",
        component: () => import("../views/Finance/report/stats/MonthlyTrend.vue"),
        meta: { title: "月度收支趋势", hideTabbar: true, keepAlive: true },
      },
      {
        path: "finance/report/card-flow",
        name: "FinanceReportCardFlow",
        component: () => import("../views/Finance/report/flow/CardFlow.vue"),
        meta: { title: "银行卡收支明细", hideTabbar: true, keepAlive: true },
      },
      {
        path: "finance/report/transfer-list",
        name: "FinanceReportTransferList",
        component: () => import("../views/Finance/report/flow/TransferList.vue"),
        meta: { title: "转账明细查询", hideTabbar: true },
      },
      {
        path: "finance/report/debt-overview",
        name: "FinanceReportDebtOverview",
        component: () => import("../views/Finance/report/debt/DebtOverview.vue"),
        meta: { title: "负债统计", hideTabbar: true, keepAlive: true },
      },
      // 理财投资模块
      {
        path: "finance/report/fund",
        name: "FinanceFund",
        component: () => import("../views/Finance/report/fund/Fund.vue"),
        meta: { title: "理财总览", hideTabbar: true },
      },
      {
        path: "finance/report/fund/register",
        name: "FinanceFundRegister",
        component: () => import("../views/Finance/report/fund/FundRegister.vue"),
        meta: { title: "理财登记", hideTabbar: true },
      },
      {
        path: "finance/report/fund/trend",
        name: "FinanceFundTrend",
        component: () => import("../views/Finance/report/fund/FundTrend.vue"),
        meta: { title: "变动走势图", hideTabbar: true },
      },
      {
        path: "finance/report/fund/daily",
        name: "FinanceFundDaily",
        component: () => import("../views/Finance/report/fund/FundDaily.vue"),
        meta: { title: "每日净值登记", hideTabbar: true },
      },
      {
        path: "finance/report/fund/earnings",
        name: "FinanceFundEarnings",
        component: () => import("../views/Finance/report/fund/FundEarnings.vue"),
        meta: { title: "收益明细", hideTabbar: true },
      },
      // 预算管理模块
      {
        path: "finance/budget",
        name: "FinanceBudget",
        component: () => import("../views/Finance/budget/List.vue"),
        meta: { title: "预算登记", hideTabbar: true },
      },
      // 预算类型选择
      {
        path: "finance/budget/type-select",
        name: "FinanceBudgetTypeSelect",
        component: () => import("../views/Finance/budget/TypeSelect.vue"),
        meta: { title: "选择预算类型", hideTabbar: true },
      },
      // 购物预算
      {
        path: "finance/budget/shopping",
        name: "FinanceBudgetShopping",
        component: () => import("../views/Finance/budget/Shopping.vue"),
        meta: { title: "购物预算", hideTabbar: true },
      },
      {
        path: "finance/budget/shopping/:id",
        name: "FinanceBudgetShoppingEdit",
        component: () => import("../views/Finance/budget/Shopping.vue"),
        meta: { title: "编辑购物预算", hideTabbar: true },
      },
      // 出行预算
      {
        path: "finance/budget/travel",
        name: "FinanceBudgetTravel",
        component: () => import("../views/Finance/budget/Travel.vue"),
        meta: { title: "出行预算", hideTabbar: true },
      },
      {
        path: "finance/budget/travel/:id",
        name: "FinanceBudgetTravelEdit",
        component: () => import("../views/Finance/budget/Travel.vue"),
        meta: { title: "编辑出行预算", hideTabbar: true },
      },
      // 餐饮预算
      {
        path: "finance/budget/eat",
        name: "FinanceBudgetEat",
        component: () => import("../views/Finance/budget/Eat.vue"),
        meta: { title: "餐饮预算", hideTabbar: true },
      },
      {
        path: "finance/budget/eat/:id",
        name: "FinanceBudgetEatEdit",
        component: () => import("../views/Finance/budget/Eat.vue"),
        meta: { title: "编辑餐饮预算", hideTabbar: true },
      },
      // 预算详情
      {
        path: "finance/budget/detail/:id",
        name: "FinanceBudgetDetail",
        component: () => import("../views/Finance/budget/Detail.vue"),
        meta: { title: "预算详情", hideTabbar: true },
      },
      // 数据管理模块
      {
        path: "finance/data",
        name: "FinanceDataManage",
        component: () => import("../views/Finance/data/DataManage.vue"),
        meta: { title: "数据管理", hideTabbar: true },
      },
      {
        path: "finance/data/check",
        name: "FinanceDataCheck",
        component: () => import("../views/Finance/data/DbCheck.vue"),
        meta: { title: "数据库检查", hideTabbar: true },
      },
      {
        path: "finance/data/export",
        name: "FinanceDataExport",
        component: () => import("../views/Finance/data/DbExport.vue"),
        meta: { title: "导出数据库", hideTabbar: true },
      },
      {
        path: "finance/data/import",
        name: "FinanceDataImport",
        component: () => import("../views/Finance/data/DbImport.vue"),
        meta: { title: "数据导入", hideTabbar: true },
      },
      {
        path: "finance/data/backup",
        name: "FinanceDataBackup",
        component: () => import("../views/Finance/data/DbBackup.vue"),
        meta: { title: "数据库备份", hideTabbar: true },
      },
      {
        path: "finance/data/login-log",
        name: "FinanceDataLoginLog",
        component: () => import("../views/Finance/data/LoginLog.vue"),
        meta: { title: "登录日志", hideTabbar: true },
        beforeEnter: () => {
          if (import.meta.env.VITE_APP_DEMO === "true") {
            return { name: "FinanceData" };
          }
        },
      },
      {
        path: "finance/data/deleted-card-flows",
        name: "FinanceDataDeletedCardFlows",
        component: () => import("../views/Finance/data/DeletedCardFlows.vue"),
        meta: { title: "已删卡流水", hideTabbar: true },
      },
      // 动态/日记模块
      {
        path: "diary",
        name: "Diary",
        component: () => import("../views/Diary/index.vue"),
        meta: { title: "动态" },
      },
      {
        path: "diary/add",
        name: "DiaryAdd",
        component: () => import("../views/Diary/Add.vue"),
        meta: { title: "发布动态", hideTabbar: true },
      },
      {
        path: "diary/detail",
        name: "DiaryDetail",
        component: () => import("../views/Diary/Detail.vue"),
        meta: { title: "动态详情", hideTabbar: true },
      },
      // 日历待办
      {
        path: "todo/calendar",
        name: "TodoCalendar",
        component: () => import("../views/Todo/Calendar.vue"),
        meta: { title: "日程日历", hideTabbar: true },
      },
      // 个人中心
      {
        path: "user",
        name: "User",
        component: () => import("../views/User/index.vue"),
        meta: { title: "我的" },
      },
      {
        path: "user/pin-manage",
        name: "PinManage",
        component: () => import("../views/User/security/PinManage.vue"),
        meta: { title: "PIN 码管理", hideTabbar: true },
      },
      {
        path: "user/pin-setup",
        name: "PinSetup",
        component: () => import("../views/User/security/PinSetup.vue"),
        meta: { title: "设置 PIN 码", hideTabbar: true },
      },

      {
        path: "user/resource-manage",
        name: "ResourceManage",
        component: () => import("../views/User/resource/ResourceManage.vue"),
        meta: { title: "文件资源管理", hideTabbar: true },
      },
      {
        path: "user/resource-list",
        name: "ResourceList",
        component: () => import("../views/User/resource/ResourceList.vue"),
        meta: { title: "资源列表", hideTabbar: true },
      },
      {
        path: "user/app-settings",
        name: "AppSettings",
        component: () => import("../views/User/settings/AppSettings.vue"),
        meta: { title: "应用设置", hideTabbar: true },
      },
      {
        path: "user/category-manage",
        name: "CategoryManage",
        component: () => import("../views/User/category/CategoryManage.vue"),
        meta: { title: "分类管理", hideTabbar: true },
      },
      {
        path: "user/bank-category-manage",
        name: "BankCategoryManage",
        component: () =>
          import("../views/User/category/BankCategoryManage.vue"),
        meta: { title: "银行分类管理", hideTabbar: true },
      },
      // 银行卡管理
      {
        path: "card",
        name: "BankCard",
        component: () => import("../views/BankCard/index.vue"),
        redirect: "/card/debit",
        meta: { title: "银行卡管理", hideTabbar: true },
        children: [
          {
            path: "debit",
            name: "BankCardDebit",
            component: () => import("../views/BankCard/debit.vue"),
            meta: { keepAlive: true },
          },
          {
            path: "credit",
            name: "BankCardCredit",
            component: () => import("../views/BankCard/credit.vue"),
            meta: { keepAlive: true },
          },
        ],
      },
      // 信用卡专项（独立功能页面，不在 /card 下）
      {
        path: "credit-center",
        name: "CreditCenter",
        component: () => import("../views/BankCard/CreditCenter.vue"),
        meta: { title: "信用卡专项", hideTabbar: true },
      },
      {
        path: "credit-center/installment",
        name: "CreditInstallment",
        component: () => import("../views/BankCard/Installment.vue"),
        meta: { title: "创建分期", hideTabbar: true },
      },
      {
        path: "credit-center/installment/list",
        name: "CreditInstallmentList",
        component: () => import("../views/BankCard/InstallmentList.vue"),
        meta: { title: "分期列表", hideTabbar: true },
      },
      // 【临时测试】信用卡全功能录入
      {
        path: "credit-full",
        name: "CreditFull",
        component: () => import("../views/BankCard/credit/AddFull.vue"),
        meta: { title: "信用卡全功能录入", hideTabbar: true },
      },
      // 额度独立管理 + 同银行共享额度池（痛点1 / 痛点2）
      {
        path: "credit/limit-manage",
        name: "CreditLimitManage",
        component: () => import("../views/BankCard/credit/LimitManage.vue"),
        meta: { title: "额度与共享池管理", hideTabbar: true },
      },
      // 外币消费登记 / 对账（痛点4）
      {
        path: "credit/foreign-register",
        name: "CreditForeignRegister",
        component: () => import("../views/BankCard/credit/ForeignRegister.vue"),
        meta: { title: "外币消费登记对账", hideTabbar: true },
      },
      {
        path: "card/add",
        name: "BankCardAdd",
        component: () => import("../views/BankCard/card/Add.vue"),
        meta: { title: "添加卡片", hideTabbar: true },
      },
      {
        path: "card/edit",
        name: "BankCardEdit",
        component: () => import("../views/BankCard/card/Edit.vue"),
        meta: { title: "编辑卡片", hideTabbar: true },
      },
      {
        path: "card/logs",
        name: "BankCardLogs",
        component: () => import("../views/BankCard/card/Logs.vue"),
        meta: { title: "卡片关联日志", hideTabbar: true },
      },
      {
        path: "card/flow",
        name: "CardFlow",
        component: () => import("../views/BankCard/card/flow/List.vue"),
        meta: { title: "卡片流水", hideTabbar: true, keepAlive: true },
      },
      // 账单管理
      {
        path: "card/bill/list",
        name: "BillList",
        component: () => import("../views/BankCard/bill/List.vue"),
        meta: { title: "信用卡账单列表", hideTabbar: true, keepAlive: true },
      },
      {
        path: "card/bill/detail",
        name: "BillDetail",
        component: () => import("../views/BankCard/bill/Detail.vue"),
        meta: { title: "信用卡账单详情", hideTabbar: true },
      },
      {
        path: "card/bill/ledger",
        name: "BillLedger",
        component: () => import("../views/BankCard/bill/Ledger.vue"),
        meta: { title: "账单流水明细", hideTabbar: true, keepAlive: true },
      },
      // 还款记录
      {
        path: "card/repay/list",
        name: "RepayList",
        component: () => import("../views/BankCard/repay/List.vue"),
        meta: { title: "信用卡还款记录", hideTabbar: true },
      },
      {
        path: "card/repay/detail",
        name: "RepayDetail",
        component: () => import("../views/BankCard/repay/Detail.vue"),
        meta: { title: "信用卡还款详情", hideTabbar: true },
      },
      {
        path: "card/repay/add",
        name: "RepayAdd",
        component: () => import("../views/BankCard/repay/Add.vue"),
        meta: { title: "信用卡添加还款", hideTabbar: true },
      },
      {
        path: "card/repay/edit",
        name: "RepayEdit",
        component: () => import("../views/BankCard/repay/Edit.vue"),
        meta: { title: "信用卡编辑还款", hideTabbar: true },
      },
      {
        path: "profile-edit",
        name: "ProfileEdit",
        component: () => import("../views/User/ProfileEdit.vue"),
        meta: { title: "编辑资料", hideTabbar: true },
      },

      // 工资核算模块
      {
        path: "work/job-setting",
        name: "WorkJobSetting",
        component: () => import("../views/Work/JobSetting.vue"),
        meta: { title: "工作信息设置", hideTabbar: true },
      },
      {
        path: "work/salary-calendar",
        name: "WorkSalaryCalendar",
        component: () => import("../views/Work/SalaryCalendar.vue"),
        meta: { title: "工资日历", hideTabbar: true },
      },
      {
        path: "work/salary-day",
        name: "WorkSalaryDay",
        component: () => import("../views/Work/SalaryDay.vue"),
        meta: { title: "每日工资详情", hideTabbar: true },
      },
      {
        path: "work/salary-stat",
        name: "WorkSalaryStat",
        component: () => import("../views/Work/SalaryStat.vue"),
        meta: { title: "月度工资统计", hideTabbar: true },
      },
    ],
  },
];

// 导出路由表
export default RouterMap
