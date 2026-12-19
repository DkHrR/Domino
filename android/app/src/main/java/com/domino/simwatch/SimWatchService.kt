package com.domino.simwatch

import android.Manifest
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.telephony.PhoneStateListener
import android.telephony.ServiceState
import android.telephony.SubscriptionManager
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class SimWatchService : Service() {
    private val tracker = SimOutageTracker()
    private val mainHandler = Handler(Looper.getMainLooper())

    private var subscriptionManager: SubscriptionManager? = null
    private var defaultTelephonyManager: TelephonyManager? = null
    private val latestServiceStates = mutableMapOf<Int, Int>()
    private val registeredListeners = mutableMapOf<Int, Any>()

    private var airplaneReceiverRegistered = false
    private var subsListenerRegistered = false

    private val tickRunnable = object : Runnable {
        override fun run() {
            evaluateAllSims()
            mainHandler.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    private val airplaneReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            evaluateAllSims()
        }
    }

    private val subscriptionsChangedListener =
        object : SubscriptionManager.OnSubscriptionsChangedListener() {
            override fun onSubscriptionsChanged() {
                syncListenersWithActiveSims()
                evaluateAllSims()
            }
        }

    override fun onCreate() {
        super.onCreate()
        subscriptionManager = getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
        defaultTelephonyManager = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager

        val initialNotification = AlertNotifier.buildOngoingNotification(
            this,
            getString(R.string.status_starting)
        )
        val serviceType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        ServiceCompat.startForeground(
            this,
            AlertNotifier.ONGOING_NOTIFICATION_ID,
            initialNotification,
            serviceType
        )

        if (!airplaneReceiverRegistered) {
            val filter = IntentFilter(Intent.ACTION_AIRPLANE_MODE_CHANGED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(airplaneReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(airplaneReceiver, filter)
            }
            airplaneReceiverRegistered = true
        }

        if (hasPhoneStatePermission() && subscriptionManager != null && !subsListenerRegistered) {
            subscriptionManager?.addOnSubscriptionsChangedListener(
                ContextCompat.getMainExecutor(this),
                subscriptionsChangedListener
            )
            subsListenerRegistered = true
        }

        syncListenersWithActiveSims()
        evaluateAllSims()
        mainHandler.postDelayed(tickRunnable, POLL_INTERVAL_MS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        WatchPrefs.setWatchingEnabled(this, true)
        syncListenersWithActiveSims()
        evaluateAllSims()
        return START_STICKY
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(tickRunnable)
        clearTelephonyListeners()
        if (subsListenerRegistered) {
            subscriptionManager?.removeOnSubscriptionsChangedListener(subscriptionsChangedListener)
            subsListenerRegistered = false
        }
        if (airplaneReceiverRegistered) {
            unregisterReceiver(airplaneReceiver)
            airplaneReceiverRegistered = false
        }
        tracker.resetAll()
        if (!WatchPrefs.isWatchingEnabled(this)) {
            updateStatusText(getString(R.string.status_stopped))
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun hasPhoneStatePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.READ_PHONE_STATE
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun isAirplaneModeOn(): Boolean {
        return Settings.Global.getInt(
            contentResolver,
            Settings.Global.AIRPLANE_MODE_ON,
            0
        ) != 0
    }

    private data class WatchedSim(
        val subscriptionId: Int,
        val slotLabel: String,
        val label: String,
        val tm: TelephonyManager?
    )

    private fun formatHhMm(epochMs: Long): String {
        return SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(epochMs))
    }

    private fun listActiveSims(): List<WatchedSim> {
        val baseTm = defaultTelephonyManager
        if (!hasPhoneStatePermission() || subscriptionManager == null) {
            return emptyList()
        }
        val infos = try {
            subscriptionManager?.activeSubscriptionInfoList.orEmpty()
        } catch (_: SecurityException) {
            emptyList()
        }
        return infos.map { info ->
            val subId = info.subscriptionId
            val slotNumber = if (info.simSlotIndex >= 0) info.simSlotIndex + 1 else 1
            val slotLabel = "SIM $slotNumber"
            val carrier = info.carrierName?.toString()?.trim().orEmpty()
            val label = if (carrier.isNotEmpty()) "$slotLabel ($carrier)" else slotLabel
            WatchedSim(
                subscriptionId = subId,
                slotLabel = slotLabel,
                label = label,
                tm = baseTm?.createForSubscriptionId(subId)
            )
        }
    }

    private fun syncListenersWithActiveSims() {
        val activeSims = listActiveSims()
        val activeIds = activeSims.map { it.subscriptionId }.toSet()

        val staleIds = registeredListeners.keys.filter { it !in activeIds }
        for (staleId in staleIds) {
            unregisterListenerForSub(staleId)
        }
        tracker.pruneRemovedSims(activeIds)

        for (sim in activeSims) {
            if (!registeredListeners.containsKey(sim.subscriptionId) && sim.tm != null) {
                registerListenerForSub(sim.subscriptionId, sim.tm)
            }
        }
    }

    private fun registerListenerForSub(subId: Int, tm: TelephonyManager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val cb = ServiceCallbackApi31 { state ->
                latestServiceStates[subId] = state
                evaluateAllSims()
            }
            tm.registerTelephonyCallback(ContextCompat.getMainExecutor(this), cb)
            registeredListeners[subId] = cb
        } else {
            @Suppress("DEPRECATION")
            val listener = object : PhoneStateListener() {
                @Deprecated("Deprecated in Java")
                override fun onServiceStateChanged(serviceState: ServiceState?) {
                    latestServiceStates[subId] = serviceState?.state ?: ServiceState.STATE_OUT_OF_SERVICE
                    evaluateAllSims()
                }
            }
            @Suppress("DEPRECATION")
            tm.listen(listener, PhoneStateListener.LISTEN_SERVICE_STATE)
            registeredListeners[subId] = listener
        }

        val currentState = try {
            tm.serviceState?.state
        } catch (_: SecurityException) {
            null
        }
        if (currentState != null) {
            latestServiceStates[subId] = currentState
        }
    }

    private fun unregisterListenerForSub(subId: Int) {
        val token = registeredListeners.remove(subId) ?: return
        latestServiceStates.remove(subId)
        val tm = defaultTelephonyManager?.createForSubscriptionId(subId) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (token is TelephonyCallback) {
                tm.unregisterTelephonyCallback(token)
            }
        } else {
            @Suppress("DEPRECATION")
            if (token is PhoneStateListener) {
                tm.listen(token, PhoneStateListener.LISTEN_NONE)
            }
        }
    }

    private fun clearTelephonyListeners() {
        val ids = registeredListeners.keys.toList()
        for (id in ids) {
            unregisterListenerForSub(id)
        }
    }

    private fun evaluateAllSims() {
        if (!hasPhoneStatePermission()) {
            val msg = getString(R.string.status_permissions_needed)
            updateStatusText(msg)
            updateOngoingNotification(msg)
            return
        }

        val sims = listActiveSims()
        if (sims.isEmpty()) {
            tracker.resetAll()
            val msg = "Watching · No SIM detected."
            updateStatusText(msg)
            updateOngoingNotification(msg)
            return
        }

        val airplaneOn = isAirplaneModeOn()
        val nowMs = SystemClock.elapsedRealtime()
        val summaryLines = mutableListOf<String>()

        for (sim in sims) {
            val polledState = try {
                sim.tm?.serviceState?.state
            } catch (_: SecurityException) {
                null
            }
            val effectiveState = polledState ?: latestServiceStates[sim.subscriptionId] ?: ServiceState.STATE_OUT_OF_SERVICE
            latestServiceStates[sim.subscriptionId] = effectiveState

            val hasMobileService = effectiveState == ServiceState.STATE_IN_SERVICE
            val prevService = WatchPrefs.getLastServiceState(this, sim.subscriptionId)
            var watchingSinceHhMm = WatchPrefs.getWatchingSinceHhMm(this, sim.subscriptionId)
            var lastChangeHhMm = WatchPrefs.getLastChangeHhMm(this, sim.subscriptionId)
            if (prevService == null) {
                val nowHhMm = formatHhMm(System.currentTimeMillis())
                WatchPrefs.setInitialSimObservation(this, sim.subscriptionId, hasMobileService, nowHhMm)
                watchingSinceHhMm = nowHhMm
                lastChangeHhMm = null
            } else {
                if (watchingSinceHhMm == null) {
                    val nowHhMm = formatHhMm(System.currentTimeMillis())
                    WatchPrefs.setWatchingSinceHhMm(this, sim.subscriptionId, nowHhMm)
                    watchingSinceHhMm = nowHhMm
                }
                if (prevService != hasMobileService) {
                    val nowHhMm = formatHhMm(System.currentTimeMillis())
                    WatchPrefs.setLastSimServiceChange(this, sim.subscriptionId, hasMobileService, nowHhMm)
                    WatchPrefs.appendStateChange(
                        this,
                        StateChangeEntry(
                            timeHhMm = nowHhMm,
                            simSlotLabel = sim.slotLabel,
                            inService = hasMobileService
                        )
                    )
                    lastChangeHhMm = nowHhMm
                }
            }

            val eval = tracker.evaluate(
                subscriptionId = sim.subscriptionId,
                simPresent = true,
                airplaneModeOn = airplaneOn,
                hasMobileService = hasMobileService,
                nowMs = nowMs
            )

            if (eval.shouldAlert) {
                AlertNotifier.postOutageAlert(
                    context = this,
                    simLabel = sim.label,
                    subscriptionId = sim.subscriptionId,
                    isTest = false
                )
            }

            val changeSuffix = if (lastChangeHhMm != null) {
                "Watching since $watchingSinceHhMm · Last change: $lastChangeHhMm"
            } else {
                "Watching since $watchingSinceHhMm · No change seen since watching started"
            }

            val line = when (eval.status) {
                SimWatchStatus.AIRPLANE_MODE ->
                    "${sim.label}: No service (airplane mode on) · $changeSuffix"
                SimWatchStatus.IN_SERVICE ->
                    "${sim.label}: In service · $changeSuffix"
                SimWatchStatus.NO_SERVICE_WAITING -> {
                    val mins = (eval.outageDurationMs / 60_000L).toInt()
                    val secs = ((eval.outageDurationMs % 60_000L) / 1000L).toInt()
                    "${sim.label}: No service (${mins}m ${secs}s / 10m) · $changeSuffix"
                }
                SimWatchStatus.ALERTED ->
                    "${sim.label}: No service (10+ min, alert sent) · $changeSuffix"
                SimWatchStatus.NO_SIM -> "${sim.label}: Not present"
            }
            summaryLines.add(line)
        }

        val fullStatus = summaryLines.joinToString("\n")
        updateStatusText("Watching:\n$fullStatus")
        updateOngoingNotification(summaryLines.joinToString(" · "))
    }

    private fun updateOngoingNotification(summaryText: String) {
        val notif = AlertNotifier.buildOngoingNotification(this, summaryText)
        NotificationManagerCompat.from(this).notify(AlertNotifier.ONGOING_NOTIFICATION_ID, notif)
    }

    private fun updateStatusText(text: String) {
        WatchPrefs.setStatusText(this, text)
        sendBroadcast(Intent(ACTION_STATUS_UPDATED).setPackage(packageName))
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private class ServiceCallbackApi31(
        private val onState: (Int) -> Unit
    ) : TelephonyCallback(), TelephonyCallback.ServiceStateListener {
        override fun onServiceStateChanged(serviceState: ServiceState) {
            onState(serviceState.state)
        }
    }

    companion object {
        const val ACTION_STATUS_UPDATED = "com.domino.simwatch.STATUS_UPDATED"
        private const val POLL_INTERVAL_MS = 15_000L

        fun start(context: Context) {
            WatchPrefs.setWatchingEnabled(context, true)
            val intent = Intent(context, SimWatchService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            WatchPrefs.setWatchingEnabled(context, false)
            WatchPrefs.setStatusText(context, context.getString(R.string.status_stopped))
            context.stopService(Intent(context, SimWatchService::class.java))
            context.sendBroadcast(Intent(ACTION_STATUS_UPDATED).setPackage(context.packageName))
        }
    }
}
