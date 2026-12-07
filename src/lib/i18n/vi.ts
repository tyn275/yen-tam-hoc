export const vi = {
  app: {
    name: 'Yên Tâm Học',
    tagline: 'Không bỏ lỡ thông báo, nhẹ lòng học tập',
    loading: 'Đang tải…',
    languageLabel: 'Ngôn ngữ',
    back: 'Quay lại',
    retry: 'Thử lại',
    cancel: 'Hủy',
    save: 'Lưu',
    edit: 'Chỉnh sửa',
    delete: 'Xóa',
    confirmDelete: 'Xác nhận xóa',
    signOut: 'Đăng xuất',
    InstallHintIos: 'Trên iPhone: bấm Chia sẻ → Thêm vào Màn hình chính để nhận thông báo đẩy.',
  },
  nav: {
    mainLabel: 'Điều hướng chính',
    reminders: 'Lịch nhắc',
    tasks: 'Nhiệm vụ',
    progress: 'Tiến độ',
  },
  auth: {
    loginTitle: 'Đăng nhập',
    registerTitle: 'Đăng ký',
    fullName: 'Họ và tên',
    email: 'Email',
    password: 'Mật khẩu',
    switchToLogin: 'Đã có tài khoản? Đăng nhập',
    switchToRegister: 'Chưa có tài khoản? Đăng ký',
    checkEmailTitle: 'Kiểm tra email của bạn',
    checkEmailSentTo: 'Mở email gửi tới',
    checkEmailHint: 'Bấm vào liên kết xác nhận trong email để hoàn tất đăng ký.',
    backToLogin: 'Về đăng nhập',
    notices: {
      invalid_credentials: 'Email hoặc mật khẩu không đúng.',
      email_not_confirmed: 'Vui lòng xác nhận email trước khi đăng nhập.',
      confirmation: 'Vui lòng kiểm tra hộp thư để xác nhận email.',
      network: 'Không thể kết nối. Vui lòng kiểm tra mạng và thử lại.',
      name: 'Vui lòng nhập họ và tên.',
      email: 'Vui lòng nhập địa chỉ email hợp lệ.',
      password: 'Vui lòng nhập mật khẩu.',
      short: 'Mật khẩu cần ít nhất 6 ký tự.',
      weak_password: 'Vui lòng chọn mật khẩu mạnh hơn.',
      rate: 'Bạn đã thử nhiều lần. Vui lòng chờ một lát rồi thử lại.',
      exists: 'Email này đã được đăng ký. Vui lòng đăng nhập.',
      unknown: 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.',
    },
  },
  reminders: {
    pageTitle: 'Lịch nhắc',
    todayTitle: 'Hôm nay',
    addButton: 'Thêm lịch nhắc',
    createTitle: 'Thêm lịch nhắc',
    editTitle: 'Sửa lịch nhắc',
    savedListTitle: 'Lịch đã lưu',
    emptyRules: 'Chưa có lịch nhắc nào. Hãy chọn khung giờ cố định để yên tâm tập trung.',
    nextReminderTitle: 'Lần nhắc tiếp theo',
    noUpcoming: 'Chưa có lượt nhắc sắp tới',
    dueListTitle: 'Cần kiểm tra ngay',
    openConfirm: 'Xác nhận kiểm tra',
    confirmedPeaceBanner: (nextText: string) =>
      `Bạn đã kiểm tra xong. Lần nhắc tiếp theo: ${nextText}. Bây giờ bạn có thể yên tâm làm việc khác.`,
    channelLabel: 'Kênh cần kiểm tra',
    timeLabel: 'Giờ nhắc (giờ Việt Nam)',
    timeSingleLabel: 'Giờ nhắc',
    addTime: '+ Thêm giờ',
    removeTime: 'Xóa giờ',
    repeatLabel: 'Chế độ nhắc',
    daily: 'Hằng ngày',
    weekly: 'Hằng tuần',
    weekdaysLabel: 'Chọn ngày trong tuần',
    saveRule: 'Lưu lịch',
    deleteDialogTitle: 'Xóa lịch nhắc?',
    deleteDialogBody: (summary: string) =>
      `Lịch nhắc "${summary}" sẽ bị xóa và các lượt nhắc tương lai sẽ bị hủy.`,
    validationPickDay: 'Hãy chọn ít nhất một ngày trong tuần.',
    validationUniqueTimes: 'Các giờ nhắc trong cùng một lần tạo phải khác nhau.',
    validationPickTime: 'Hãy chọn ít nhất một giờ nhắc.',
    saveSuccess: 'Đã lưu lịch nhắc.',
    deleteSuccess: 'Đã xóa lịch nhắc.',
    saveFailed: 'Không thể lưu lịch nhắc. Vui lòng thử lại.',
    pushSectionTitle: 'Thông báo trên thiết bị này',
    pushEnabled: 'Đã bật nhận thông báo đẩy',
    pushDisabled: 'Đang tắt nhận thông báo trên thiết bị này',
    pushUnsupported: 'Trình duyệt này chưa hỗ trợ Web Push (cần HTTPS hoặc cài PWA ra Màn hình chính trên iOS).',
    pushDenied: 'Quyền thông báo đang bị chặn. Hãy mở Cài đặt trình duyệt / điện thoại để cấp quyền thông báo cho trang này.',
    pushMissingKey: 'Chưa cấu hình khóa VITE_VAPID_PUBLIC_KEY trong biến môi trường.',
    enablePush: 'Bật thông báo',
    disablePush: 'Tắt thông báo',
    pushEnabledToast: 'Đã bật thông báo trên thiết bị này.',
    pushDisabledToast: 'Đã tắt thông báo trên thiết bị này.',
  },
  confirm: {
    pageTitle: 'Xác nhận đã kiểm tra',
    channelField: 'Kênh kiểm tra',
    scheduledField: 'Giờ nhắc',
    statusField: 'Trạng thái',
    statusPending: 'Chưa xác nhận',
    statusConfirmed: 'Đã xác nhận',
    confirmedAtLabel: (timeText: string) => `Đã xác nhận lúc ${timeText}`,
    openChannelApp: (channel: string) => `Mở ${channel} để kiểm tra`,
    confirmButton: 'Đã kiểm tra (+10 EXP)',
    alreadyConfirmedNotice: 'Lượt nhắc này đã được xác nhận trước đó (không cộng thêm EXP).',
    newlyConfirmedBanner: 'Tuyệt vời! Bạn vừa nhận +10 EXP và có thể yên tâm tập trung.',
    notFound: 'Không tìm thấy lượt nhắc này hoặc lượt nhắc đã bị hủy.',
    notDueYet: 'Chưa đến giờ của lượt nhắc này.',
    confirmFailed: 'Không thể lưu xác nhận. Vui lòng bấm Thử lại.',
    backToReminders: 'Về lịch nhắc',
  },
  tasks: {
    pageTitle: 'Nhiệm vụ',
    addButton: 'Thêm nhiệm vụ',
    createTitle: 'Thêm nhiệm vụ',
    editTitle: 'Sửa nhiệm vụ',
    filterAll: 'Tất cả',
    filterPending: 'Chưa hoàn thành',
    filterCompleted: 'Đã hoàn thành',
    statusPending: 'Chưa hoàn thành',
    statusCompleted: 'Đã hoàn thành',
    overdueTag: 'Quá hạn',
    duePrefix: 'Hạn:',
    completedPrefix: 'Hoàn thành:',
    titleField: 'Tên nhiệm vụ',
    titlePlaceholder: 'Ví dụ: Nộp bài tập tiếng Nhật tuần 5',
    dueField: 'Thời hạn',
    subjectField: 'Môn học (tùy chọn)',
    subjectPlaceholder: 'Ví dụ: ITSS in Japanese 2',
    noteField: 'Ghi chú (tùy chọn)',
    notePlaceholder: 'Ví dụ: Nộp trên kênh Slack của lớp',
    markComplete: 'Hoàn thành (+20 EXP)',
    reopen: 'Mở lại (-20 EXP)',
    emptyAll: 'Chưa có nhiệm vụ nào. Hãy thêm deadline để theo dõi nhẹ nhàng hơn.',
    emptyFiltered: 'Không có nhiệm vụ nào trong mục này.',
    validationTitle: 'Vui lòng nhập tên nhiệm vụ.',
    validationDue: 'Vui lòng chọn thời hạn hợp lệ.',
    saveSuccess: 'Đã lưu nhiệm vụ.',
    deleteDialogTitle: 'Xóa nhiệm vụ?',
    deleteDialogBody: (title: string) => `Bạn có chắc muốn xóa nhiệm vụ "${title}" không?`,
    deleteSuccess: 'Đã xóa nhiệm vụ.',
    completedToast: '+20 EXP · Đã hoàn thành nhiệm vụ!',
    reopenedToast: '-20 EXP · Đã mở lại nhiệm vụ.',
    badgeEarnedToast: '🏅 Chúc mừng! Bạn vừa mở khóa huy hiệu mới!',
  },
  progress: {
    pageTitle: 'Tiến độ',
    thisWeekSection: 'Tuần này',
    weeklyHistorySection: 'Lịch sử theo tuần',
    badgesSection: 'Huy hiệu',
    levelLabel: (level: number) => `Cấp ${level}`,
    nextLevelHint: (nextLevel: number, neededXp: number) =>
      `Còn ${neededXp} EXP để lên Cấp ${nextLevel} tuần này (100 EXP / cấp)`,
    thisWeekShort: 'Tuần này',
    weeksAgoShort: (weeksAgo: number) => `${weeksAgo} tuần trước`,
    badgeEarned: 'Đã đạt',
    badgeLocked: 'Chưa đạt',
    streakBadgeTitle: 'Không lỡ việc 7 ngày liên tiếp',
    streakBadgeCondition: 'Có lượt nhắc và xác nhận đủ trong ngày suốt 7 ngày liên tiếp',
    streakUnit: (current: number, target: number) => `${current}/${target} ngày`,
    earlyBadgeTitle: 'Xử lý trước hạn 5 lần',
    earlyBadgeCondition: 'Hoàn thành 5 nhiệm vụ trước thời hạn',
    earlyUnit: (current: number, target: number) => `${current}/${target} nhiệm vụ`,
  },
  time: {
    today: 'Hôm nay',
    tomorrow: 'Ngày mai',
    weekdaysShort: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const,
  },
}

export type Dictionary = {
  app: { [K in keyof typeof vi.app]: string }
  nav: { [K in keyof typeof vi.nav]: string }
  auth: {
    [K in Exclude<keyof typeof vi.auth, 'notices'>]: string
  } & {
    notices: { [K in keyof typeof vi.auth.notices]: string }
  }
  reminders: {
    [K in Exclude<keyof typeof vi.reminders, 'confirmedPeaceBanner' | 'deleteDialogBody'>]: string
  } & {
    confirmedPeaceBanner: (nextText: string) => string
    deleteDialogBody: (summary: string) => string
  }
  confirm: {
    [K in Exclude<keyof typeof vi.confirm, 'confirmedAtLabel' | 'openChannelApp'>]: string
  } & {
    confirmedAtLabel: (timeText: string) => string
    openChannelApp: (channel: string) => string
  }
  tasks: {
    [K in Exclude<keyof typeof vi.tasks, 'deleteDialogBody'>]: string
  } & {
    deleteDialogBody: (title: string) => string
  }
  progress: {
    [K in Exclude<
      keyof typeof vi.progress,
      'levelLabel' | 'nextLevelHint' | 'weeksAgoShort' | 'streakUnit' | 'earlyUnit'
    >]: string
  } & {
    levelLabel: (level: number) => string
    nextLevelHint: (nextLevel: number, neededXp: number) => string
    weeksAgoShort: (weeksAgo: number) => string
    streakUnit: (current: number, target: number) => string
    earlyUnit: (current: number, target: number) => string
  }
  time: {
    today: string
    tomorrow: string
    weekdaysShort: readonly [string, string, string, string, string, string, string]
  }
}
