package com.novaai.companion

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class NovaNotificationListenerService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        // Relays notification summaries to Nova HUD only when user explicitly grants Notification Access
        sbn ?: return
    }
}
