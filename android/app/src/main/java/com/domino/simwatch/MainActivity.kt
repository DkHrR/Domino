package com.domino.simwatch

import android.Manifest
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.CheckBox
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat

class MainActivity : AppCompatActivity() {
    private lateinit var statusText: TextView
    private lateinit var historyText: TextView
    private lateinit var startButton: Button
    private lateinit var stopButton: Button
    private lateinit var testAlertButton: Button
    private lateinit var clearHistoryButton: Button
    private lateinit var batterySettingsButton: Button
    private lateinit var locationStatusText: TextView
    private lateinit var locationSettingsButton: Button
    private lateinit var screenLockStatusText: TextView
    private lateinit var securitySettingsButton: Button
    private lateinit var openFindHubButton: Button
    private lateinit var findHubCheckedBox: CheckBox

    private var pendingAction: PendingAction? = null

    private enum class PendingAction {
        START_WATCH,
        TEST_ALERT
    }

    private val statusReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            refreshUi()
        }
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        val action = pendingAction
        pendingAction = null
        when (action) {
            PendingAction.START_WATCH -> {
                if (hasPhoneStatePermission()) {
                    SimWatchService.start(this)
                } else {
                    WatchPrefs.setStatusText(this, getString(R.string.status_permissions_needed))
                }
                refreshUi()
            }
            PendingAction.TEST_ALERT -> {
                triggerTestAlertNow()
                refreshUi()
            }
            null -> refreshUi()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        statusText = findViewById(R.id.statusText)
        historyText = findViewById(R.id.historyText)
        startButton = findViewById(R.id.startButton)
        stopButton = findViewById(R.id.stopButton)
        testAlertButton = findViewById(R.id.testAlertButton)
        clearHistoryButton = findViewById(R.id.clearHistoryButton)
        batterySettingsButton = findViewById(R.id.batterySettingsButton)
        locationStatusText = findViewById(R.id.locationStatusText)
        locationSettingsButton = findViewById(R.id.locationSettingsButton)
        screenLockStatusText = findViewById(R.id.screenLockStatusText)
        securitySettingsButton = findViewById(R.id.securitySettingsButton)
        openFindHubButton = findViewById(R.id.openFindHubButton)
        findHubCheckedBox = findViewById(R.id.findHubCheckedBox)

        startButton.setOnClickListener { handleStartClick() }
        stopButton.setOnClickListener {
            SimWatchService.stop(this)
            refreshUi()
        }
        testAlertButton.setOnClickListener { handleTestAlertClick() }
        clearHistoryButton.setOnClickListener {
            WatchPrefs.clearStateHistory(this)
            refreshUi()
        }
        batterySettingsButton.setOnClickListener { openBatterySettings() }
        locationSettingsButton.setOnClickListener {
            openSettingsAction(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
        }
        securitySettingsButton.setOnClickListener {
            openSettingsAction(Settings.ACTION_SECURITY_SETTINGS)
        }
        openFindHubButton.setOnClickListener { openFindHubUrl() }
        findHubCheckedBox.isChecked = WatchPrefs.isFindHubChecked(this)
        findHubCheckedBox.setOnCheckedChangeListener { _, isChecked ->
            WatchPrefs.setFindHubChecked(this, isChecked)
        }

        refreshUi()
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(SimWatchService.ACTION_STATUS_UPDATED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(statusReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(statusReceiver, filter)
        }
        refreshUi()
    }

    override fun onStop() {
        super.onStop()
        unregisterReceiver(statusReceiver)
    }

    private fun handleStartClick() {
        val missing = mutableListOf<String>()
        if (!hasPhoneStatePermission()) {
            missing.add(Manifest.permission.READ_PHONE_STATE)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasPostNotificationPermission()) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS)
        }

        if (missing.isEmpty()) {
            SimWatchService.start(this)
            refreshUi()
        } else {
            pendingAction = PendingAction.START_WATCH
            permissionLauncher.launch(missing.toTypedArray())
        }
    }

    private fun handleTestAlertClick() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasPostNotificationPermission()) {
            pendingAction = PendingAction.TEST_ALERT
            permissionLauncher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
            return
        }
        triggerTestAlertNow()
    }

    private fun triggerTestAlertNow() {
        AlertNotifier.postOutageAlert(
            context = this,
            simLabel = null,
            subscriptionId = 0,
            isTest = true
        )
    }

    private fun hasPhoneStatePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.READ_PHONE_STATE
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasPostNotificationPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun openBatterySettings() {
        val appDetailsIntent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", packageName, null)
        )
        try {
            startActivity(appDetailsIntent)
        } catch (_: ActivityNotFoundException) {
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: ActivityNotFoundException) {
                // Settings activity unavailable on this device
            }
        }
    }

    private fun openSettingsAction(action: String) {
        try {
            startActivity(Intent(action))
        } catch (_: ActivityNotFoundException) {
            try {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            } catch (_: ActivityNotFoundException) {
                // Settings activity unavailable on this device
            }
        }
    }

    private fun openFindHubUrl() {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/android/find")))
        } catch (_: ActivityNotFoundException) {
            // No browser available on this device
        }
    }

    private fun refreshUi() {
        val watching = WatchPrefs.isWatchingEnabled(this)
        startButton.isEnabled = !watching
        stopButton.isEnabled = watching
        statusText.text = if (watching) {
            WatchPrefs.getStatusText(this)
        } else {
            getString(R.string.status_stopped)
        }

        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        val locationEnabled = lm != null && LocationManagerCompat.isLocationEnabled(lm)
        locationStatusText.text = BeforeYouLoseStatus.locationText(locationEnabled)

        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val deviceSecure = km != null && km.isDeviceSecure
        screenLockStatusText.text = BeforeYouLoseStatus.screenLockText(deviceSecure)

        findHubCheckedBox.isChecked = WatchPrefs.isFindHubChecked(this)

        val entries = WatchPrefs.getStateHistory(this)
        clearHistoryButton.isEnabled = entries.isNotEmpty()
        historyText.text = if (entries.isEmpty()) {
            getString(R.string.history_empty)
        } else {
            entries.asReversed().joinToString("\n") { it.formatDisplay() }
        }
    }
}
