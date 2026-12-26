// 所有部件共用一套 400 × 420 的坐标，盒盖、帽子和表情可以独立运动。
export const artwork = `
<svg class="lulu-art" viewBox="0 0 400 420" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="fur" cx=".54" cy=".22" r=".78">
      <stop stop-color="#ffe479"/><stop offset=".48" stop-color="#ffbe28"/><stop offset=".85" stop-color="#f09212"/><stop offset="1" stop-color="#d76913"/>
    </radialGradient>
    <radialGradient id="cheeks" cx=".48" cy=".64" r=".67">
      <stop stop-color="#f47b0a"/><stop offset=".56" stop-color="#ff8909"/><stop offset=".82" stop-color="#ffa320"/><stop offset="1" stop-color="#ffd458"/>
    </radialGradient>
    <radialGradient id="fleece" cx=".44" cy=".25" r=".8">
      <stop stop-color="white"/><stop offset=".7" stop-color="#fff5e3"/><stop offset="1" stop-color="#e9bea4"/>
    </radialGradient>
    <linearGradient id="orange" x2=".2" y2="1">
      <stop stop-color="#ffb232"/><stop offset=".55" stop-color="#fa7210"/><stop offset="1" stop-color="#d95409"/>
    </linearGradient>
    <linearGradient id="velvet" x2=".26" y2="1">
      <stop stop-color="#ff5c51"/><stop offset=".53" stop-color="#e52337"/><stop offset="1" stop-color="#a50c32"/>
    </linearGradient>
    <linearGradient id="foil" x2=".95" y2=".2">
      <stop stop-color="#ca621b"/><stop offset=".18" stop-color="#ffba3c"/><stop offset=".45" stop-color="#fff1a2"/>
      <stop offset=".71" stop-color="#ffc64f"/><stop offset="1" stop-color="#da7219"/>
    </linearGradient>
    <path id="glint" d="M0-15Q2-2 11 0Q2 2 0 15Q-2 2-11 0Q-2-2 0-15" fill="#fff4aa"/>
    <g id="lulu-ear">
      <ellipse rx="19" ry="24" fill="url(#fur)" stroke="#ffda69" stroke-width="2"/>
      <ellipse cx="1" cy="2" rx="12" ry="16" fill="#f09c20"/>
    </g>
    <g id="lulu-eye">
      <ellipse rx="21" ry="22" fill="url(#fleece)" stroke="#d68835" stroke-width="2"/>
      <g transform="rotate(12)">
        <ellipse cx="5" cy="3" rx="16" ry="20" fill="#25466e"/>
        <ellipse cx="7" cy="2" rx="13" ry="17" fill="#181725"/>
        <ellipse cx="7" cy="13" rx="9" ry="4" fill="#363555"/>
        <circle cx="11" cy="-7" r="3.7" fill="white"/><circle cx="6" cy="-1" r="1.6" fill="#d2e7ff"/>
      </g>
    </g>
    <g id="lulu-leg">
      <path d="M-26-42H28L25-3Q25 8 13 8H-25Q-46 7-31-13Z" fill="url(#fur)"/>
      <path d="M-22 5q-1-5 3-9m9 10q-1-6 3-9" fill="none" stroke="#da7918" stroke-width="2" stroke-linecap="round"/>
    </g>
    <g id="bow-loop">
      <path d="M202 290Q169 236 144 260Q122 294 202 297Z" fill="url(#foil)" stroke="#d57328" stroke-width="1.6"/>
      <path d="M194 291Q163 258 150 270Q141 285 194 291" fill="#ac4216"/>
      <path d="M190 292Q169 269 152 276Q161 287 190 292" fill="url(#foil)"/>
      <path d="M146 263Q161 247 183 271" fill="none" stroke="#fff1ad" stroke-width="3"/>
    </g>
    <g id="mitten">
      <ellipse rx="17" ry="21" fill="url(#fur)"/>
      <path d="M-8-4l-1 6M-2-6l-1 6" stroke="#d98419" stroke-width="2" stroke-linecap="round"/>
    </g>
  </defs>
  <ellipse class="gift-shadow" cx="200" cy="398" rx="124" ry="11" fill="#03121f" opacity=".54"/>
  <g class="gift-float">
    <g class="lulu">
      <use href="#lulu-leg" transform="translate(138 391)"/>
      <use href="#lulu-leg" transform="translate(262 391) scale(-1 1)"/>
      <path d="M104 344Q104 238 151 220H249Q296 238 296 344Z" fill="url(#fur)"/>
      <path d="M108 315Q201 331 292 315L303 365Q262 377 216 371Q200 351 184 371Q137 378 97 365Z" fill="url(#orange)"/>
      <path d="M107 325Q197 338 293 325M105 359Q148 369 180 364M220 364Q254 369 296 359" fill="none" stroke="#ff9d33" stroke-width="3"/>
      <path d="M267 231Q213 284 111 318" stroke="#b8cc74" stroke-width="10" fill="none"/>
      <path d="M267 229Q213 282 111 316" stroke="#e7ed9c" stroke-width="3" fill="none"/>
      <g transform="translate(108 331) rotate(-16)">
        <ellipse rx="34" ry="30" fill="#abbe65"/>
        <circle cx="-31" r="9" fill="#5c995d"/><circle cx="31" r="9" fill="#5c995d"/>
        <ellipse cy="7" rx="30" ry="23" fill="url(#fleece)"/>
        <g fill="#352b26" stroke="#fff4d8" stroke-width="3">
          <circle cx="-14" cy="-12" r="6"/><circle cx="14" cy="-12" r="6"/>
        </g>
        <path d="M-7-3H7Q0 14-7-3" fill="#f47e69"/>
        <circle cx="-20" cy="3" r="5" fill="#ffc3a7"/><circle cx="20" cy="3" r="5" fill="#ffc3a7"/>
      </g>
      <path d="M144 227Q83 233 97 280Q106 302 149 291M256 227Q317 233 303 280Q294 302 251 291" fill="url(#fur)"/>
      <g class="lulu-head">
        <use href="#lulu-ear" transform="translate(103 108) rotate(-45)"/>
        <use href="#lulu-ear" transform="translate(297 108) rotate(45)"/>
        <path d="M78 183Q82 159 110 119C133 79 154 70 200 70S267 79 290 119Q318 159 322 183C332 235 280 268 200 268S68 235 78 183" fill="url(#fur)"/>
        <g class="lulu-face">
          <g class="lulu-eyes">
            <use href="#lulu-eye" transform="translate(143 132) rotate(12)"/>
            <use href="#lulu-eye" transform="translate(257 132) scale(-1 1) rotate(12)"/>
          </g>
          <path class="lulu-smile" d="M127 140q16-22 32 0M241 140q16-22 32 0" stroke="#532b1e" stroke-width="6" stroke-linecap="round" fill="none"/>
          <path class="lulu-dizzy" d="M129 124l27 12-29 7M271 124l-27 12 29 7" fill="none" stroke="#512821" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
        </g>
        <path d="M73 196C73 158 123 140 200 140S327 158 327 196C327 242 276 271 200 271S73 242 73 196" fill="url(#cheeks)"/>
        <path d="M87 176Q104 150 170 148M313 176Q296 150 230 148" stroke="#ffcd54" stroke-width="4" stroke-linecap="round" fill="none" opacity=".48"/>
        <path class="lulu-mouth" d="M181 224Q200 232 219 224Q201 239 181 224" fill="#963605"/>
        <path class="lulu-smile" d="M179 224Q200 230 221 224Q203 251 179 224" fill="#a73017"/>
        <g class="lulu-hat">
          <path d="M123 89Q168-7 258 19Q304 33 317 72L277 68L278 89Z" fill="url(#velvet)"/>
          <path d="M250 34Q274 48 276 73L295 74Q283 46 250 34" fill="#a91131"/>
          <path d="M152 59Q177 28 218 25" fill="none" stroke="#ff8672" stroke-width="6" stroke-linecap="round"/>
          <use href="#glint" transform="translate(213 48) scale(.7)"/>
          <path d="M128 68Q200 50 272 68C297 71 298 107 272 104Q200 90 128 104C102 107 103 71 128 68" fill="url(#fleece)"/>
          <path d="M128 80Q174 65 237 74" fill="none" stroke="white" stroke-width="7" stroke-linecap="round"/>
          <g class="lulu-pom">
            <path d="M314 52q0-25 14-25Q339 39 314 52" fill="#83ad3d"/>
            <path d="M313 51l-3-12" stroke="#667530" stroke-width="6" stroke-linecap="round"/>
            <path d="M288 73C288 39 341 38 341 73C341 88 331 90 315 90S288 87 288 73" fill="url(#cheeks)" stroke="#ffdc6a" stroke-width="2"/>
            <ellipse cx="302" cy="58" rx="6" ry="3" transform="rotate(-32 302 58)" fill="#ffe68a"/>
          </g>
        </g>
        <g class="lulu-print" fill="#9c463a" opacity=".8">
          <g transform="translate(264 203) rotate(28)">
            <path d="M-15 4Q-15-6-20-17C-38-61 22-63 18-26L13 4Z"/>
            <rect x="-14" y="10" width="28" height="25" rx="10"/>
            <path d="M-18-32l33 9m-35 1 35 9m-27 31h22" fill="none" stroke="#ffb276" stroke-width="3"/>
          </g>
        </g>
        <path class="lulu-drop" d="M301 168Q276 200 301 201Q323 199 301 168" fill="#91e5ff" stroke="#fff" stroke-width="3"/>
      </g>
    </g>
    <g class="gift-position">
      <g class="gift-box">
        <rect x="122" y="304" width="156" height="89" rx="10" fill="url(#velvet)" stroke="#7c172d" stroke-width="2"/>
        <path d="M130 329v52q0 5 10 5" fill="none" stroke="#ff7568" stroke-width="3" opacity=".55"/>
        <g fill="#ffcd76">
          <use href="#glint" transform="translate(154 348) scale(.78)"/><use href="#glint" transform="translate(250 365) scale(.75)"/>
          <use href="#glint" transform="translate(168 374) scale(.4)"/><use href="#glint" transform="translate(231 339) scale(.46)"/>
          <circle cx="145" cy="370" r="2"/><circle cx="170" cy="339" r="2"/><circle cx="239" cy="377" r="2"/><circle cx="260" cy="341" r="2"/>
        </g>
        <path d="M185 312h30v81h-30z" fill="url(#foil)"/>
        <rect x="123" y="307" width="154" height="19" rx="3" fill="#610f23" opacity=".45"/>
        <rect class="gift-light" x="123" y="300" width="154" height="12" rx="6" fill="#fffcd4"/>
        <g class="gift-lid">
          <rect x="113" y="289" width="174" height="31" rx="7" fill="url(#velvet)" stroke="#a1122e" stroke-width="2"/>
          <path d="M120 293h159" stroke="#ff9c74" stroke-width="3" stroke-linecap="round"/>
          <rect x="183" y="289" width="34" height="31" rx="2" fill="url(#foil)"/>
          <g class="gift-bow">
            <use href="#bow-loop"/><use href="#bow-loop" transform="translate(400 0) scale(-1 1)"/>
            <path d="M200 287Q184 291 161 318L174 314L178 324L200 293L226 324L229 313L241 319Q219 290 200 287" fill="url(#foil)"/>
            <rect x="186" y="276" width="28" height="24" rx="10" fill="url(#foil)" stroke="#d77a28" stroke-width="1.4"/>
          </g>
        </g>
      </g>
    </g>
    <g class="lulu-paws">
      <use href="#mitten" transform="translate(134 299) rotate(33)"/>
      <use href="#mitten" transform="translate(266 299) rotate(-33)"/>
    </g>
  </g>
  <g class="gift-boot">
    <path d="M363 137l-31 34Q266 140 256 198L347 261L412 177Z" fill="url(#velvet)" stroke="#731e32" stroke-width="5"/>
    <path d="M256 188l100 64-12 21-97-63Q241 196 256 188" fill="#542835"/>
    <path d="M352 139l60 44" stroke="#fff2dd" stroke-width="30" stroke-linecap="round"/>
  </g>
  <g class="gift-punch">
    <rect x="158" y="23" width="84" height="79" rx="20" fill="url(#velvet)"/>
    <rect x="149" y="58" width="102" height="35" rx="16" fill="url(#fleece)"/>
    <g fill="url(#fur)" stroke="#ae663b" stroke-width="3">
      <rect x="139" y="87" width="119" height="68" rx="27"/>
      <path d="M166 125v28m29-28v28m29-28v28"/>
      <rect x="127" y="100" width="62" height="34" rx="17" transform="rotate(12 150 120)"/>
    </g>
  </g>
</svg>`;
