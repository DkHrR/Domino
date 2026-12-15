package com.domino.simwatch

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

object AlertNotifier {
    const val CHANNEL_ONGOING_ID = "sim_watch_status"
    const val CHANNEL_ALERTS_ID = "sim_watch_alerts"
    const val ONGOING_NOTIFICATION_ID = 1001
    private const val TEST_ALERT_NOTIFICATION_ID = 2099
    private const val BASE_ALERT_NOTIFICATION_ID = 2100

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val ongoingChannel = NotificationChannel(
            CHANNEL_ONGOING_ID,
            context.getString(R.string.ongoing_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = context.getString(R.string.ongoing_channel_desc)
            setShowBadge(false)
        }

        val alertsChannel = NotificationChannel(
            CHANNEL_ALERTS_ID,
            context.getString(R.string.alert_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = context.getString(R.string.alert_channel_desc)
            enableVibration(true)
        }

        manager.createNotificationChannel(ongoingChannel)
        manager.createNotificationChannel(alertsChannel)
    }

    fun buildOngoingNotification(context: Context, summaryText: String): Notification {
        ensureChannels(context)
        val openAppIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(context, CHANNEL_ONGOING_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(context.getString(R.string.ongoing_title))
            .setContentText(summaryText)
            .setStyle(NotificationCompat.BigTextStyle().bigText(summaryText))
            .setContentIntent(openAppIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    fun postOutageAlert(context: Context, simLabel: String?, subscriptionId: Int, isTest: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        ensureChannels(context)

        val openAppPendingIntent = PendingIntent.getActivity(
            context,
            subscriptionId + 10,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val dial1930Intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:1930"))
        val dialPendingIntent = PendingIntent.getActivity(
            context,
            1930,
            dial1930Intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (isTest) {
            "Test alert · ${context.getString(R.string.alert_title)}"
        } else if (!simLabel.isNullOrBlank()) {
            "$simLabel · ${context.getString(R.string.alert_title)}"
        } else {
            context.getString(R.string.alert_title)
        }

        val body = context.getString(R.string.alert_body)
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setContentIntent(openAppPendingIntent)
            .setAutoCancel(true)
            .addAction(
                android.R.drawable.ic_menu_call,
                context.getString(R.string.alert_call_1930),
                dialPendingIntent
            )
            .build()

        val notificationId = if (isTest) {
            TEST_ALERT_NOTIFICATION_ID
        } else {
            BASE_ALERT_NOTIFICATION_ID + (subscriptionId and 0x0FFF)
        }

        NotificationManagerCompat.from(context).notify(notificationId, notification)
    }
}
