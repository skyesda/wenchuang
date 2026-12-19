<script setup>
import { computed } from 'vue'

const props = defineProps({
  productKey: { type: String, default: 'postcard' },
  imageUrl: { type: String, default: '' },
  alt: { type: String, default: '产品样机预览' },
})

const ready = computed(() => Boolean(props.imageUrl))
</script>

<template>
  <div class="mockup" :class="`mock-${productKey}`" role="img" :aria-label="alt">
    <!-- 帆布袋：暖色灰泥墙前的悬挂静物 -->
    <template v-if="productKey === 'tote'">
      <div class="tote-stage">
        <span class="tote-light" aria-hidden="true"></span>
        <span class="tote-rail" aria-hidden="true"><i></i></span>
        <span class="tote-shadow" aria-hidden="true"></span>
        <div class="tote-body">
          <div class="tote-strap tote-strap-a" aria-hidden="true"></div>
          <div class="tote-strap tote-strap-b" aria-hidden="true"></div>
          <span class="tote-eyelets" aria-hidden="true"><i></i><i></i></span>
          <span class="tote-stitch" aria-hidden="true"></span>
          <div class="tote-print">
            <img v-if="ready" :src="imageUrl" :alt="alt" draggable="false" />
            <span v-else class="mock-wait">正在生成样机预览…</span>
          </div>
          <span class="tote-label" aria-hidden="true">街巷纹样</span>
        </div>
        <span class="scene-caption caption-tote" aria-hidden="true">CANVAS TOTE · 12OZ</span>
      </div>
    </template>

    <!-- 明信片：靛青绒布上的平铺静物 -->
    <template v-else-if="productKey === 'postcard'">
      <div class="postcard-stage">
        <span class="pc-cloth" aria-hidden="true"></span>
        <span class="pc-tape" aria-hidden="true"></span>
        <span class="pc-stamp" aria-hidden="true"><i></i></span>
        <span class="pc-postmark" aria-hidden="true"><b>江岸</b></span>
        <div class="postcard-back" aria-hidden="true">
          <div class="pb-title">
            <span>POST CARD</span>
            <i></i>
          </div>
          <div class="pb-rule"></div>
          <div class="pb-rule"></div>
          <div class="pb-rule short"></div>
          <div class="pb-code">
            <i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>
          </div>
        </div>
        <div class="postcard-front">
          <img v-if="ready" :src="imageUrl" :alt="alt" draggable="false" />
          <span v-else class="mock-wait">样机生成中…</span>
        </div>
        <span class="scene-caption caption-postcard" aria-hidden="true">POSTCARD · 148 × 100 MM</span>
      </div>
    </template>

    <!-- 冰箱贴：复古搪瓷冰箱门 -->
    <template v-else>
      <div class="fridge-stage">
        <span class="fridge-edge" aria-hidden="true"></span>
        <span class="fridge-handle" aria-hidden="true"></span>
        <span class="fridge-note" aria-hidden="true">
          <i></i><i></i><i></i>
        </span>
        <span class="fridge-dot dot-a" aria-hidden="true"></span>
        <span class="fridge-dot dot-b" aria-hidden="true"></span>
        <div class="magnet-wrap">
          <div class="magnet-shadow" aria-hidden="true"></div>
          <div class="magnet-body">
            <img v-if="ready" :src="imageUrl" :alt="alt" draggable="false" />
            <span v-else class="mock-wait">正在生成样机预览…</span>
          </div>
          <span class="magnet-gloss" aria-hidden="true"></span>
        </div>
        <span class="scene-caption caption-magnet" aria-hidden="true">FRIDGE MAGNET · 80 × 60 MM</span>
      </div>
    </template>

    <span class="mock-note">样机示意</span>
  </div>
</template>

<style scoped>
.mockup {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 0;
  overflow: hidden;
  background: #d9cdb9;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mock-wait {
  font-family: var(--serif);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--muted);
}

.mock-note {
  position: absolute;
  left: 12px;
  top: 12px;
  z-index: 8;
  font-family: var(--serif);
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--on-accent);
  background: rgba(178, 58, 36, 0.9);
  padding: 3px 7px;
  border-radius: 0;
  border: 1px solid rgba(255, 250, 240, 0.45);
  pointer-events: none;
}

.scene-caption {
  position: absolute;
  right: 14px;
  bottom: 12px;
  z-index: 6;
  font-family: var(--label);
  font-size: 8.5px;
  letter-spacing: 0.18em;
  color: rgba(255, 250, 240, 0.78);
  pointer-events: none;
}

/* ================= 帆布袋 ================= */
.tote-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  overflow: hidden;
  background:
    linear-gradient(118deg, transparent 0 33%, rgba(255, 246, 228, 0.35) 33% 48%, transparent 48% 68%, rgba(255, 246, 228, 0.22) 68% 78%, transparent 78%),
    radial-gradient(circle at 32% 24%, #e8c9a6 0%, transparent 62%),
    linear-gradient(160deg, #cfa884 0%, #bd916c 46%, #a67854 100%);
}

.tote-stage::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(0deg, rgba(90, 54, 32, 0.05) 0 1px, transparent 1px 4px),
    radial-gradient(rgba(70, 40, 20, 0.16) 0.5px, transparent 0.7px);
  background-size:
    auto,
    4px 4px;
  opacity: 0.7;
  pointer-events: none;
}

.tote-stage::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 27%;
  background: linear-gradient(180deg, transparent, rgba(83, 48, 28, 0.42));
  pointer-events: none;
}

.tote-light {
  position: absolute;
  width: 74%;
  height: 90%;
  left: -16%;
  top: -18%;
  background: linear-gradient(120deg, rgba(255, 242, 216, 0.36), transparent 62%);
  transform: rotate(-8deg);
  pointer-events: none;
}

.tote-rail {
  position: absolute;
  left: 12%;
  right: 12%;
  top: 7%;
  height: 7px;
  z-index: 4;
  background: linear-gradient(180deg, #6d4a2f, #4b3120);
  box-shadow:
    0 2px 0 rgba(255, 244, 224, 0.18),
    0 6px 10px rgba(62, 35, 18, 0.32);
}

.tote-rail i {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  transform: translate(-50%, 2px);
  background: radial-gradient(circle at 36% 32%, #e2c38a, #96703e 68%, #5f4527);
  box-shadow: 0 2px 4px rgba(48, 28, 12, 0.45);
}

.tote-shadow {
  position: absolute;
  left: 50%;
  bottom: 5%;
  width: 48%;
  height: 8%;
  transform: translateX(-50%);
  border-radius: 50%;
  background: rgba(54, 32, 16, 0.45);
  filter: blur(9px);
  z-index: 1;
}

.tote-body {
  position: relative;
  z-index: 3;
  width: 52%;
  height: 63%;
  margin-bottom: 8%;
  border-radius: 3px 3px 10px 10px;
  background:
    repeating-linear-gradient(0deg, rgba(114, 94, 63, 0.07) 0 1px, transparent 1px 3px),
    repeating-linear-gradient(90deg, rgba(114, 94, 63, 0.06) 0 1px, transparent 1px 3px),
    linear-gradient(100deg, #f4ecd9 0%, #eadfc8 48%, #d8c8aa 100%);
  box-shadow:
    0 22px 26px -12px rgba(60, 37, 20, 0.52),
    inset 0 2px 0 rgba(255, 252, 244, 0.72),
    inset 8px 0 14px -8px rgba(255, 252, 244, 0.5),
    inset -10px 0 16px -8px rgba(120, 98, 64, 0.3),
    inset 0 -12px 18px rgba(126, 102, 66, 0.18);
}

.tote-strap {
  position: absolute;
  top: -31%;
  width: 17%;
  height: 38%;
  border: 6px solid #eadfc8;
  border-bottom: 0;
  border-radius: 50% 50% 0 0 / 72% 72% 0 0;
  box-shadow:
    inset 0 2px 3px rgba(111, 92, 62, 0.28),
    0 1px 2px rgba(80, 56, 30, 0.25);
  z-index: -1;
}

.tote-strap::after {
  content: '';
  position: absolute;
  inset: 0;
  border-right: 5px solid #d8c9ab;
  border-left: 5px solid #f1e7d2;
  border-top: 5px solid #e2d5ba;
  border-radius: 50% 50% 0 0 / 72% 72% 0 0;
  opacity: 0.55;
}

.tote-strap-a {
  left: 14%;
  transform: rotate(-4deg);
}

.tote-strap-b {
  right: 14%;
  transform: rotate(4deg);
}

.tote-eyelets {
  position: absolute;
  top: 5%;
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  padding: 0 16%;
  pointer-events: none;
}

.tote-eyelets i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #f4e8d0, #9b8663 70%, #6b5a40);
  box-shadow: inset 0 0 0 2px rgba(248, 240, 224, 0.55);
}

.tote-stitch {
  position: absolute;
  inset: 4.5% 4% 4%;
  border: 1px dashed rgba(113, 92, 60, 0.36);
  pointer-events: none;
}

.tote-print {
  position: absolute;
  left: 11%;
  right: 11%;
  top: 11%;
  bottom: 15%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(247, 238, 220, 0.36);
  box-shadow: inset 0 0 0 1px rgba(99, 78, 48, 0.12);
}

.tote-print img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  mix-blend-mode: multiply;
  filter: saturate(0.97) contrast(1.03);
}

.tote-label {
  position: absolute;
  right: 7%;
  bottom: 5.6%;
  padding: 2px 5px;
  font-family: var(--serif);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: #5a4a33;
  background: #f3e9d3;
  border: 1px solid rgba(94, 75, 48, 0.45);
  box-shadow: 1px 1px 0 rgba(94, 75, 48, 0.2);
  transform: rotate(-1.5deg);
}

/* ================= 明信片 ================= */
.postcard-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background:
    radial-gradient(circle at 42% 30%, #35525c 0%, transparent 58%),
    linear-gradient(155deg, #25404a 0%, #1a2f37 55%, #132329 100%);
}

.pc-cloth {
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(52deg, rgba(255, 250, 238, 0.045) 0 1px, transparent 1px 4px),
    repeating-linear-gradient(-52deg, rgba(0, 0, 0, 0.12) 0 1px, transparent 1px 5px);
  opacity: 0.8;
  pointer-events: none;
}

.pc-tape {
  position: absolute;
  left: 13%;
  top: 11%;
  width: 80px;
  height: 22px;
  z-index: 5;
  transform: rotate(-32deg);
  background:
    repeating-linear-gradient(90deg, rgba(168, 123, 50, 0.24) 0 5px, transparent 5px 10px),
    rgba(226, 203, 156, 0.82);
  box-shadow: 0 2px 4px rgba(8, 15, 18, 0.32);
  border-left: 2px dotted rgba(255, 250, 240, 0.45);
  border-right: 2px dotted rgba(255, 250, 240, 0.45);
}

.pc-stamp {
  position: absolute;
  right: 12%;
  top: 12%;
  z-index: 5;
  width: 46px;
  height: 54px;
  padding: 4px;
  background: #f3ead6;
  box-shadow: 0 3px 6px rgba(6, 13, 16, 0.38);
  transform: rotate(4deg);
}

.pc-stamp::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, #1a2f37 1.4px, transparent 1.6px);
  background-size: 6px 6px;
  opacity: 0.32;
  pointer-events: none;
}

.pc-stamp i {
  display: block;
  width: 100%;
  height: 100%;
  background:
    radial-gradient(circle at 50% 34%, #d9a441 0 6px, transparent 7px),
    linear-gradient(180deg, transparent 0 48%, #1a2f37 48% 66%, transparent 66%),
    linear-gradient(135deg, #b23a24 0%, #8d2b1a 100%);
  border: 1px solid rgba(23, 38, 43, 0.45);
}

.pc-postmark {
  position: absolute;
  right: 17%;
  top: 21%;
  z-index: 4;
  width: 58px;
  height: 58px;
  border: 1.5px solid rgba(246, 236, 215, 0.56);
  border-radius: 50%;
  display: grid;
  place-items: center;
  transform: rotate(-12deg);
  pointer-events: none;
}

.pc-postmark::before,
.pc-postmark::after {
  content: '';
  position: absolute;
  top: 50%;
  width: 52px;
  height: 1px;
  background: repeating-linear-gradient(90deg, rgba(246, 236, 215, 0.54) 0 6px, transparent 6px 9px);
}

.pc-postmark::before {
  left: -48px;
}

.pc-postmark::after {
  left: -40px;
  transform: translateY(7px);
}

.pc-postmark b {
  font-family: var(--serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: rgba(246, 236, 215, 0.74);
}

.postcard-back {
  position: absolute;
  width: 57%;
  aspect-ratio: 148 / 100;
  left: 15%;
  top: 25%;
  transform: rotate(-8deg);
  background:
    linear-gradient(135deg, #fbf5e8 0%, #eee5d1 100%);
  border-radius: 1px;
  box-shadow:
    0 16px 24px -12px rgba(5, 12, 15, 0.55),
    0 2px 3px rgba(5, 12, 15, 0.28);
  border: 1px solid rgba(120, 102, 72, 0.22);
  overflow: hidden;
}

.pb-title {
  position: absolute;
  left: 9%;
  top: 9%;
  right: 9%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--label);
  font-size: 8px;
  letter-spacing: 0.22em;
  color: rgba(92, 76, 52, 0.64);
}

.pb-title i {
  flex: 1;
  height: 1px;
  margin-left: 8px;
  background: rgba(120, 102, 72, 0.32);
}

.pb-rule {
  position: absolute;
  right: 9%;
  top: 34%;
  width: 35%;
  height: 1px;
  background: rgba(120, 102, 72, 0.3);
}

.pb-rule + .pb-rule {
  top: 47%;
}

.pb-rule.short {
  top: 60%;
  width: 24%;
}

.pb-code {
  position: absolute;
  left: 9%;
  bottom: 10%;
  display: flex;
  gap: 2px;
  align-items: flex-end;
}

.pb-code i {
  display: block;
  width: 2px;
  height: 16px;
  background: repeating-linear-gradient(180deg, rgba(47, 42, 33, 0.62) 0 2px, transparent 2px 3px);
}

.pb-code i:nth-child(3n) {
  height: 21px;
  width: 3px;
}

.pb-code i:nth-child(4n) {
  height: 13px;
}

.postcard-front {
  position: relative;
  z-index: 3;
  width: 64%;
  aspect-ratio: 148 / 100;
  transform: rotate(2.2deg);
  border-radius: 2px;
  overflow: hidden;
  background: #f6efdf;
  border: 4px solid #f8f1e2;
  box-shadow:
    0 26px 32px -16px rgba(4, 10, 12, 0.65),
    0 3px 6px rgba(4, 10, 12, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}

.postcard-front img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* ================= 冰箱贴 ================= */
.fridge-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background:
    radial-gradient(circle at 78% 18%, rgba(255, 252, 240, 0.62) 0%, transparent 48%),
    linear-gradient(155deg, #c7d2c3 0%, #aebcaa 48%, #8e9d8e 100%);
}

.fridge-stage::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.055) 0 1px, transparent 1px 3px),
    repeating-linear-gradient(90deg, rgba(50, 68, 58, 0.035) 0 1px, transparent 1px 5px);
  pointer-events: none;
}

.fridge-edge {
  position: absolute;
  top: 0;
  bottom: 0;
  right: 9%;
  width: 2px;
  background: rgba(50, 68, 58, 0.28);
  box-shadow:
    4px 0 0 rgba(255, 252, 240, 0.34),
    8px 0 12px rgba(38, 52, 44, 0.2);
}

.fridge-handle {
  position: absolute;
  right: 4.2%;
  top: 18%;
  bottom: 22%;
  width: 9px;
  border-radius: 6px;
  background: linear-gradient(90deg, #5d6d63, #93a398 45%, #58685e);
  box-shadow:
    0 6px 10px rgba(35, 48, 40, 0.35),
    inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.fridge-note {
  position: absolute;
  left: 9%;
  top: 13%;
  width: 96px;
  height: 108px;
  padding: 18px 12px 10px;
  background:
    linear-gradient(180deg, rgba(0, 0, 0, 0.04), transparent 24px),
    #f7f0df;
  box-shadow: 0 8px 14px -8px rgba(40, 54, 44, 0.48);
  transform: rotate(-3.5deg);
}

.fridge-note::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -8px;
  width: 34px;
  height: 15px;
  transform: translateX(-50%) rotate(1.5deg);
  background: rgba(217, 187, 124, 0.72);
  box-shadow: 0 1px 2px rgba(80, 60, 30, 0.22);
}

.fridge-note i {
  display: block;
  height: 1px;
  margin-top: 12px;
  background: rgba(78, 92, 82, 0.28);
}

.fridge-note i:last-child {
  width: 56%;
}

.fridge-dot {
  position: absolute;
  border-radius: 50%;
  box-shadow:
    0 4px 6px rgba(35, 48, 40, 0.35),
    inset 0 2px 2px rgba(255, 255, 255, 0.38);
}

.fridge-dot.dot-a {
  left: 18%;
  bottom: 16%;
  width: 22px;
  height: 22px;
  background: radial-gradient(circle at 35% 30%, #e28a70, #a63d28);
}

.fridge-dot.dot-b {
  left: 25%;
  bottom: 24%;
  width: 15px;
  height: 15px;
  background: radial-gradient(circle at 35% 30%, #e7c67f, #b4883e);
}

.magnet-wrap {
  position: relative;
  z-index: 3;
  width: 54%;
  aspect-ratio: 86 / 66;
  transform: rotate(-2.2deg);
  margin-left: 4%;
}

.magnet-shadow {
  position: absolute;
  inset: 6% -2% -10% 3%;
  border-radius: 16px;
  background: rgba(38, 54, 44, 0.42);
  filter: blur(10px);
  transform: translate(5px, 8px);
}

.magnet-body {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 15px;
  overflow: hidden;
  background: #f3ecdd;
  border: 2px solid rgba(255, 252, 242, 0.86);
  box-shadow:
    0 4px 0 rgba(255, 255, 255, 0.4),
    0 10px 18px -8px rgba(34, 48, 40, 0.55),
    inset 0 0 0 1px rgba(56, 72, 62, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}

.magnet-body img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.magnet-gloss {
  position: absolute;
  inset: 0;
  border-radius: 15px;
  background: linear-gradient(
    118deg,
    rgba(255, 255, 255, 0.42) 0%,
    rgba(255, 255, 255, 0.12) 22%,
    transparent 40%,
    transparent 100%
  );
  pointer-events: none;
}

@media (max-width: 720px) {
  .scene-caption {
    display: none;
  }

  .fridge-note {
    width: 68px;
    height: 80px;
  }

  .pc-tape {
    width: 56px;
  }
}
</style>
