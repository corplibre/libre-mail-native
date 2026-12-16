package com.anonymous.bulwarkmobile

import android.accounts.AccountManager
import android.content.Intent
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject

/**
 * Libre Corp device account (info.re_x.libre.account), owned by Corp Libre - Portal.
 * That app is signed with another key, so only getAccountsByType and getAuthToken work here:
 * getUserData / peekAuthToken / getPassword throw SecurityException. Everything needed comes in the
 * getAuthToken result. This app is a consumer only: it reads the account and asks the
 * portal's authenticator for an access token (authTokenType "jmap"). It never
 * holds the refresh token.
 */
class LibreAccountModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "LibreAccount"

    private val type = "info.re_x.libre.account"
    private val portalPackage = "info.re_x.libre.mdm"

    @ReactMethod
    fun accountExists(promise: Promise) {
        try {
            promise.resolve(AccountManager.get(ctx).getAccountsByType(type).isNotEmpty())
        } catch (e: Throwable) { promise.resolve(false) }
    }

    @ReactMethod
    fun accountName(promise: Promise) {
        try {
            promise.resolve(AccountManager.get(ctx).getAccountsByType(type).firstOrNull()?.name)
        } catch (e: Throwable) { promise.resolve(null) }
    }

    @ReactMethod
    fun portalInstalled(promise: Promise) {
        promise.resolve(ctx.packageManager.getLaunchIntentForPackage(portalPackage) != null)
    }

    @ReactMethod
    fun openPortal(promise: Promise) {
        val i = ctx.packageManager.getLaunchIntentForPackage(portalPackage)
        if (i == null) { promise.reject("NO_PORTAL", "portal not installed"); return }
        i.putExtra("start_signin", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
        promise.resolve(true)
    }

    /** force=true drops the cached token first so the portal renews it (used after a 401). */
    @ReactMethod
    fun getToken(force: Boolean, promise: Promise) {
        Thread {
            try {
                val am = AccountManager.get(ctx)
                val acc = am.getAccountsByType(type).firstOrNull()
                if (acc == null) { promise.reject("NO_ACCOUNT", "no Libre Corp account"); return@Thread }
                val opts = android.os.Bundle()
                if (force) opts.putBoolean("force_refresh", true)
                val b = am.getAuthToken(acc, "jmap", opts, false, null, null).result
                if (b.containsKey(AccountManager.KEY_INTENT)) { promise.reject("NEEDS_SIGNIN", "sign in again in the portal"); return@Thread }
                val err = b.getString(AccountManager.KEY_ERROR_MESSAGE)
                val token = b.getString(AccountManager.KEY_AUTHTOKEN)
                if (token == null) { promise.reject("TOKEN_FAILED", err ?: "no token"); return@Thread }
                val services = b.getString("services") ?: "{}"
                val jmap = try { JSONObject(services).optJSONObject("jmap")?.optString("url") } catch (e: Throwable) { null }
                val out = Arguments.createMap()
                out.putString("token", token)
                out.putString("email", acc.name)
                out.putString("jmapUrl", jmap ?: "")
                out.putDouble("expiresAt", b.getLong("expiresAt", 0L).toDouble())
                promise.resolve(out)
            } catch (e: Throwable) { promise.reject("TOKEN_FAILED", e.message ?: e.toString()) }
        }.start()
    }
}
