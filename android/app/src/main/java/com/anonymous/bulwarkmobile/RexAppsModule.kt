package com.anonymous.bulwarkmobile

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.UserManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray

/**
 * The native half of the RE-X apps menu (spec design/rex-app-links.md in cc-mdm-poc). It only ever acts inside
 * this app's own profile: getLaunchIntentForPackage and package queries do not cross profiles, and nothing here
 * tries to. The packages it may ask about are the ones the manifest `<queries>` block lists (generated from the
 * shared directory by scripts/sync-rex-apps.mjs).
 */
class RexAppsModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    override fun getName() = "RexApps"

    override fun getConstants(): Map<String, Any> = mapOf(
        "ownPackage" to reactApplicationContext.packageName,
        "inWorkProfile" to inWorkProfile(),
    )

    private fun inWorkProfile(): Boolean = try {
        val um = reactApplicationContext.getSystemService(UserManager::class.java)
        um != null && um.isManagedProfile
    } catch (_: Exception) {
        false
    }

    private fun installed(pkg: String): Boolean = try {
        reactApplicationContext.packageManager.getPackageInfo(pkg, 0)
        true
    } catch (_: PackageManager.NameNotFoundException) {
        false
    }

    /** Which of the given packages are installed in this profile. */
    @ReactMethod
    fun installedPackages(packages: ReadableArray, promise: Promise) {
        val out = Arguments.createArray()
        for (i in 0 until packages.size()) {
            val pkg = packages.getString(i) ?: continue
            if (installed(pkg)) out.pushString(pkg)
        }
        promise.resolve(out)
    }

    /** Opens the app's launcher activity in this profile. False when it has none or is not here. */
    @ReactMethod
    fun launch(pkg: String, promise: Promise) {
        val intent = reactApplicationContext.packageManager.getLaunchIntentForPackage(pkg)
        if (intent == null) {
            promise.resolve(false)
            return
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (_: ActivityNotFoundException) {
            promise.resolve(false)
        } catch (_: SecurityException) {
            promise.resolve(false)
        }
    }

    /**
     * Portal's company-apps screen, showing the row for [pkg]. The entry only opens a screen and takes a package
     * name from the shared directory (it cannot tell who calls it). False when Portal is not here.
     */
    @ReactMethod
    fun openCatalog(portalPackage: String, pkg: String, promise: Promise) {
        val intent = Intent("info.re_x.libre.action.OPEN_CATALOG")
            .setClassName(portalPackage, "$portalPackage.OpenCatalogActivity")
            .putExtra("package", pkg)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (_: ActivityNotFoundException) {
            promise.resolve(false)
        } catch (_: SecurityException) {
            promise.resolve(false)
        }
    }

    /** The app's Play page: market:// first, the https page when no store app answers. */
    @ReactMethod
    fun openStore(pkg: String, promise: Promise) {
        for (uri in listOf("market://details?id=$pkg", "https://play.google.com/store/apps/details?id=$pkg")) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                reactApplicationContext.startActivity(intent)
                promise.resolve(true)
                return
            } catch (_: ActivityNotFoundException) {
                // try the next form
            }
        }
        promise.resolve(false)
    }
}
