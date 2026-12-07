package com.aura.assistant

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.cos
import kotlin.math.sin

class AuraOrbView(context: Context) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var phase = 0f
    private val animator = ValueAnimator.ofFloat(0f, (Math.PI * 2).toFloat()).apply {
        duration = 5600
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener { phase = it.animatedValue as Float; invalidate() }
    }
    init { setLayerType(LAYER_TYPE_HARDWARE, null) }
    override fun onAttachedToWindow() { super.onAttachedToWindow(); animator.start() }
    override fun onDetachedFromWindow() { animator.cancel(); super.onDetachedFromWindow() }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        val radius = minOf(width, height) * .38f
        paint.shader = RadialGradient(cx, cy, radius * 1.8f, intArrayOf(0x668C75FF.toInt(), 0x2261E3ED, 0x00FF80D5), null, Shader.TileMode.CLAMP)
        canvas.drawCircle(cx, cy, radius * 1.8f, paint)
        val wobble = .07f * sin(phase * 1.2f)
        paint.shader = RadialGradient(cx - radius * .35f + radius * .12f * cos(phase), cy - radius * .37f + radius * .12f * sin(phase), radius * 1.55f,
            intArrayOf(0xFFF9D9FF.toInt(), 0xFFB798FF.toInt(), 0xFF57D7E4.toInt(), 0xFFE98BCB.toInt()), floatArrayOf(0f, .35f, .72f, 1f), Shader.TileMode.CLAMP)
        canvas.save()
        canvas.rotate(phase * 7f, cx, cy)
        canvas.scale(1f + wobble, 1f - wobble, cx, cy)
        canvas.drawCircle(cx, cy, radius, paint)
        canvas.restore()
        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1.8f
        paint.color = 0x88E9D9FF.toInt()
        canvas.drawCircle(cx, cy, radius * 1.13f + radius * .025f * sin(phase), paint)
        paint.style = Paint.Style.FILL
    }
}
