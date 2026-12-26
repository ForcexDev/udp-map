// Las seis láminas comparten la misma tinta y el mismo perro. Las superficies
// de papel cambian con el tema, pero el pelaje y el pañuelo conservan su color.
const ink = 'var(--ink)'
const paper = 'var(--paper)'
const shade = 'var(--shade)'
const mid = 'var(--mid)'
const red = 'var(--red)'
const black = '#191a20'
const white = '#fffdfa'

function SittingBody() {
  return (
    <>
      <path d="M63 86C40 92 27 91 19 77Q11 63 9 75C7 94 31 101 65 94Z" />
      <path d="M79 30Q69 43 56 51Q41 60 44 82Q45 97 57 97H79Q82 90 66 89Q79 79 85 65L97 41Z" />
      <path d="M77 58L85 95H99Q99 91 92 89L94 60Z M71 67L73 96H89Q90 92 82 90L85 61Z" />
      <path d="M61 69Q77 71 70 89L77 90M83 75L85 90" fill="none" stroke={white} strokeWidth="1.4" />
    </>
  )
}

function Dog({ pose = 'sitting' }: { pose?: 'sitting' | 'walking' | 'lookingUp' }) {
  const walking = pose === 'walking'
  return (
    <g className="welcome-dog" stroke={black} fill={black} strokeWidth="1.6">
      {walking ? (
        <>
          <path d="M42 53Q17 62 8 39Q4 30 11 31C21 45 29 48 45 42L67 41L80 32L97 42Q96 66 78 67L45 67L34 79L20 91L10 91Q9 88 16 85L27 71L28 55Z" />
          <path d="M34 59L45 59L50 76L64 87Q68 94 55 91L37 81Z M72 58L85 56L83 86Q96 92 82 92L75 91Z M88 51L110 71L114 78Q115 84 109 81L102 76L78 65Z" />
          <path d="M37 63L44 72M80 64L85 68" fill="none" stroke={white} strokeWidth="1.2" />
        </>
      ) : (
        <SittingBody />
      )}
      <path
        fill={white}
        stroke="none"
        d={
          walking
            ? 'M88 45L98 47L93 58L86 64L88 57L83 59Z'
            : 'M81 46L96 42L90 72L85 66L85 72L79 59L83 61Z'
        }
      />
      <g transform={pose === 'lookingUp' ? 'rotate(-25 85 34)' : undefined}>
        <path d="M73 38Q67 25 77 16L75 2Q77 -2 86 10L91 9L98 1Q101 1 100 14L104 21L118 23Q120 34 105 36L96 36L93 46Z" />
        <path
          fill={white}
          stroke="none"
          d="M100 20L108 22L119 23Q120 35 105 36L97 36L89 29L96 29Z"
        />
        <path d="M119 24Q120 35 105 36H97" fill="none" strokeWidth="1.2" />
        <path d="M114 22L120 22L118 26Q114 28 114 22Z" />
        <circle cx="96" cy="18" r="2" fill={white} stroke="none" />
        <path
          d="M76 15Q82 15 84 23M104 31Q109 33 113 30"
          fill="none"
          stroke={mid}
          strokeWidth="1.4"
        />
      </g>
      <path
        fill={red}
        stroke="none"
        d="M70 32Q83 42 98 37L96 44L88 52L66 40L52 43L40 37Q52 32 68 36L60 30L57 23Q68 25 70 32Z"
      />
    </g>
  )
}

function SmilingDog() {
  return (
    <g className="welcome-dog" fill={black} stroke={black} strokeWidth="1.6">
      <g transform="translate(134 0) scale(-1 1)">
        <SittingBody />
      </g>
      <path d="M38 48L42 70L46 65L49 74L58 60L54 61L63 47Z" fill={white} stroke="none" />
      <path d="M36 39L34 48L47 59L68 47L86 54L78 44L91 40Q81 34 69 40Z" fill={red} stroke="none" />
      <g transform="rotate(-12 52 28)">
        <path d="M31 26L27 3Q28 -2 43 12Q52 8 62 12L76 2Q79 1 74 25Q80 46 53 48Q25 47 31 26Z" />
        <path
          d="M33 32L42 34L52 25L62 34L72 32Q67 47 52 46Q37 46 33 32Z"
          fill={white}
          stroke="none"
        />
        <path d="M40 26Q43 22 46 26M58 26Q61 22 64 26" stroke={white} strokeWidth="2" fill="none" />
        <path d="M48 31Q52 29 56 31Q52 38 48 31ZM45 37Q52 40 59 37Q52 49 45 37Z" />
        <path d="M49 40Q52 38 55 40Q52 48 49 40Z" fill={red} stroke="none" />
      </g>
    </g>
  )
}

function SadSittingBody() {
  return (
    <>
      <path d="M63 87C46 93 33 95 23 92Q18 90 21 96C31 101 47 99 65 95Z" />
      <path d="M79 30Q69 43 56 51Q41 60 44 82Q45 97 57 97H79Q82 90 66 89Q79 79 85 65L97 41Z" />
      <path d="M77 58L85 95H99Q99 91 92 89L94 60Z M71 67L73 96H89Q90 92 82 90L85 61Z" />
      <path d="M61 69Q77 71 70 89L77 90M83 75L85 90" fill="none" stroke={white} strokeWidth="1.4" />
    </>
  )
}

function SadDog() {
  return (
    <g className="welcome-dog" fill={black} stroke={black} strokeWidth="1.6">
      <g transform="translate(134 0) scale(-1 1)">
        <SadSittingBody />
      </g>
      <path d="M38 48L42 70L46 65L49 74L58 60L54 61L63 47Z" fill={white} stroke="none" />
      <path d="M36 39L34 48L47 59L68 47L86 54L78 44L91 40Q81 34 69 40Z" fill={red} stroke="none" />
      {/* Misma silueta que SmilingDog con orejas relajadas hacia afuera y gesto apenado. */}
      <g transform="translate(0 1) rotate(5 52 28)">
        <path d="M31 26L21 9Q21 5 41 13Q52 9 63 13L83 8Q84 12 74 25Q80 46 53 48Q25 47 31 26Z" />
        <path
          d="M33 32L42 34L52 25L62 34L72 32Q67 47 52 46Q37 46 33 32Z"
          fill={white}
          stroke="none"
        />
        <path
          d="M39 24.5Q42.5 23 45.5 21M65 24.5Q61.5 23 58.5 21"
          stroke={white}
          strokeWidth="1.6"
          fill="none"
        />
        <circle cx="43" cy="27" r="2.1" fill={white} stroke="none" />
        <circle cx="61" cy="27" r="2.1" fill={white} stroke="none" />
        <path d="M48 31.5Q52 29.5 56 31.5Q52 37.5 48 31.5Z" />
        <path d="M46.5 41.5Q52 37.5 57.5 41.5" stroke={black} strokeWidth="1.8" fill="none" />
      </g>
    </g>
  )
}

function MutedPin({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} stroke="none">
      <ellipse rx="12" ry="2.6" fill={mid} opacity=".28" />
      <path
        fill={shade}
        stroke={mid}
        strokeWidth="2"
        d="M0 -3C-5 -10 -22 -24 -22 -40A22 22 0 0 1 22 -40C22 -24 5 -10 0 -3Z"
      />
      <path d="M-6 -46L6 -34M6 -46L-6 -34" stroke={mid} strokeWidth="3" strokeLinecap="round" />
    </g>
  )
}

function Pin({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} stroke="none">
      <ellipse rx="13" ry="3" fill={red} opacity=".2" />
      <path fill={red} d="M0 -3C-5 -10 -22 -24 -22 -40A22 22 0 0 1 22 -40C22 -24 5 -10 0 -3Z" />
      <circle cy="-40" r="8" fill={white} />
    </g>
  )
}

function Tree() {
  return (
    <>
      <path
        fill={shade}
        stroke="none"
        d="M-1 -40C-41 -41 -23 -119 -3 -127C14 -132 47 -44 -1 -40Z"
      />
      <path d="M0 0V-103M0 -56L14 -74M0 -75L-11 -89M0 -38L-15 -55" />
    </>
  )
}

function Library() {
  return (
    <>
      <path stroke={mid} d="M18 228H63L115 224L335 235H378M36 243H103M267 243H343M285 251H330" />
      <circle cx="295" cy="92" r="56" fill={shade} stroke="none" />
      <path d="M104 48q7 -2 11 5q3 -7 12 -8M79 65q7 -1 10 4q2 -6 9 -6" />
      {/* Fachada de Vergara 324, con cuatro bandas de vidrio sobre el acceso retirado. */}
      <path d="M63 110L115 76V224L63 228Z" fill={shade} />
      <path d="M63 110L115 76V82L63 116Z" fill={paper} />
      <path d="M63 134L115 103M63 155L115 130M63 176L115 157M63 197L115 177" />
      <path d="M72 117L107 95M72 139L107 119M72 160L107 144M72 181L107 168" stroke={mid} />
      <g transform="matrix(.89 .045 0 .93 42 2)">
        <path d="M82 83H326V235H82Z" fill={shade} />
        <path d="M85 86H323V195H85Z" fill={paper} />
        {[88, 115, 142, 169].map((y, i) => (
          <g key={y} transform={`translate(0 ${y})`} strokeWidth="1">
            <path d="M86 0H322V20H86Z" fill={shade} />
            <path d="M86 0H322V6H86Z" fill={mid} opacity=".48" stroke="none" />
            {Array.from({ length: 15 }, (_, j) => (
              <path key={j} d={`M${90 + j * 16} 0v20`} stroke={mid} strokeWidth=".85" />
            ))}
            <path d="M81 18H327L322 27H86Z" fill={ink} />
            <path d="M81 14H327V20H81Z" fill={paper} />
            {Array.from({ length: 5 }, (_, j) => (
              <g key={j} transform={`translate(${100 + j * 44 + (i % 2) * 12} 0)`}>
                <path d="M0 14V23H7V14Z" fill={shade} />
                <path d="M7 23L10 27H4L0 23" fill={mid} stroke="none" />
              </g>
            ))}
          </g>
        ))}
        <path d="M79 76H329V82L323 88H85L79 82ZM79 82H329" fill={paper} />
        <path d="M86 196H323V235H86Z" fill={mid} />
        <path d="M189 196H220V235H189Z" fill={shade} />
        <path d="M97 202H185M227 202H284M166 204V222M251 204V229" stroke={shade} />

        <path d="M82 215L253 231V235H82Z" fill={paper} />
        <path d="M281 204L300 196V235H281Z" fill={mid} />
        <path d="M300 196H326V235H300ZM300 196L281 204H300Z" fill={red} stroke="none" />
        <path d="M310 231V226H323V231" />
      </g>
      <g transform="translate(270 235) scale(.58)">
        <Tree />
      </g>
      <g transform="translate(49 235) scale(.69)">
        <Tree />
      </g>
      <Pin x={222} y={79} size={0.91} />
      <ellipse cx="143" cy="267" rx="58" ry="5" fill={shade} stroke="none" />
      <g transform="translate(80 175) scale(.94)">
        <Dog />
      </g>
    </>
  )
}

function Levels() {
  return (
    <>
      <path d="M81 73V217M309 73V217M195 124V267" strokeDasharray="3 6" stroke={mid} />
      {[132, 86, 40, -6].map((y, i) => (
        <g key={y} transform={`translate(0 ${y})`} stroke={i === 1 ? red : ink}>
          <path d="M81 79L195 28L309 79V87L195 138L81 87Z" fill={i === 1 ? red : shade} />
          <path d="M81 79L195 28L309 79L195 130Z" fill={paper} />
          <path
            d="M99 79L195 36L291 79L195 122ZM137 62L233 105M194 36L192 52L223 66L176 87L153 77M254 63L188 93"
            strokeWidth="1.25"
          />
          <path d="M137 62L176 45L212 61L173 78Z" stroke="none" fill={i === 1 ? red : shade} />
          <path d="M195 130V138" />
        </g>
      ))}
      <g stroke={red}>
        <path d="M259 167L330 147H354" />
        <circle cx="258" cy="167" r="4" fill={red} />
      </g>
      <Pin x={343} y={143} size={0.6} />
      <ellipse cx="66" cy="256" rx="53" ry="4" fill={shade} stroke="none" />
      <g transform="translate(4 164) scale(.94)">
        <Dog pose="lookingUp" />
      </g>
    </>
  )
}

function Route() {
  return (
    <>
      <path
        d="M33 110L113 73L193 107L266 77L368 123L277 164L352 198L249 248L178 216L107 248L21 207L115 163Z"
        fill={shade}
        stroke="none"
      />
      <g stroke={paper} strokeWidth="7">
        <path d="M62 94L317 211M299 90L53 207M127 235L326 141M135 171L263 230M168 87L360 177" />
      </g>
      <path stroke={mid} d="M13 153L166 81M306 84L384 120M212 240L254 260L371 203" />
      <path d="M44 123L44 82L82 61L121 82V123Z" fill={paper} />
      <path d="M40 82L82 58L125 82ZM44 89H121M54 95V123M67 95V123M97 95V123M110 95V123M36 123H129M40 129H125" />
      <path d="M75 123V104a7 7 0 0 1 14 0v19" fill={ink} />
      <path
        d="M91 147L155 177Q165 181 174 177L237 148Q247 143 236 137L213 127Q202 121 216 115L275 89"
        stroke={red}
        strokeWidth="4"
        strokeDasharray="5 10"
      />
      <circle cx="91" cy="147" r="7" stroke={red} strokeWidth="4" fill={paper} />
      <Pin x={278} y={89} size={1.2} />
      <g transform="translate(322 141) scale(.56)">
        <Tree />
      </g>
      <g transform="translate(300 153) scale(.37)">
        <Tree />
      </g>
      <ellipse cx="164" cy="250" rx="66" ry="5" fill={shade} stroke="none" />
      <g transform="translate(95 149) scale(1.1)">
        <Dog pose="walking" />
      </g>
    </>
  )
}

function Events() {
  return (
    <>
      <path stroke={mid} d="M28 238H378M90 246H198M318 247H354" />
      <g transform="translate(70 237) scale(.9)">
        <Tree />
      </g>
      <path d="M94 151V237H239V151M94 194H239V237H94Z" fill={paper} />
      <path fill={shade} d="M93 206H239V237H93Z" />
      <path d="M83 197H248V205H83Z" fill={paper} />
      {Array.from({ length: 7 }, (_, i) => (
        <path
          key={i}
          d={`M${111 + i * 16} 91h16l${(i - 2) * 8} 51v5a12 12 0 0 1 -24 0v-5Z`}
          fill={i % 2 ? paper : red}
          stroke={i % 2 ? ink : red}
        />
      ))}
      <path d="M125 174H151L148 196H128ZM151 178Q164 177 159 184Q156 188 150 188M121 174H155M136 168Q130 163 136 157M144 167Q140 164 144 160" />
      <path fill={paper} d="M174 195Q192 161 218 195ZM189 183L196 192M199 183L206 192" />
      <g transform="rotate(9 274 91)">
        <rect x="215" y="45" width="119" height="104" rx="9" fill={paper} />
        <path d="M216 74H333M241 37V56M308 37V56" strokeWidth="3" />
        {[0, 1, 2].map((row) => (
          <g key={row}>
            {[0, 1, 2, 3, 4].map((col) => (
              <circle
                key={col}
                cx={235 + col * 20}
                cy={92 + row * 20}
                r={col === 3 && row === 1 ? 10 : 3}
                fill={col === 3 && row === 1 ? red : mid}
                stroke="none"
              />
            ))}
          </g>
        ))}
      </g>
      <ellipse cx="285" cy="254" rx="54" ry="4" fill={shade} stroke="none" />
      <g transform="translate(345 158) scale(-.98 .98)">
        <Dog />
      </g>
    </>
  )
}

function Community() {
  return (
    <>
      <path d="M28 231H366M105 242H290" stroke={mid} />
      <circle cx="197" cy="148" r="100" fill={shade} stroke="none" />
      <path d="M62 230Q61 177 104 166L137 165Q176 173 187 230Z" fill={ink} />
      <path
        d="M101 166L110 148L101 121L139 109L148 124L157 136L151 138Q152 157 135 155L135 172Q113 190 101 166Z"
        fill={paper}
      />
      <path
        d="M108 154Q82 142 92 116Q91 100 111 100Q128 82 144 98Q163 95 149 114L128 119L123 137Q110 124 115 143Z"
        fill={ink}
        stroke={ink}
      />
      <path d="M76 228V204Q78 170 98 168M115 229V206" stroke={paper} />
      <path d="M157 187L179 184L191 219L169 222Z" fill={paper} />
      <path d="M145 230L166 205L180 202Q188 215 174 221L170 230Z" fill={paper} />
      <circle cx="319" cy="112" r="19" fill={ink} />
      <path d="M247 133Q234 90 285 94Q319 97 315 142L331 189H267Z" fill={ink} />
      <path
        d="M256 111L279 136L294 135L289 165L264 187L259 154Q239 155 245 139L237 136Z"
        fill={paper}
      />
      <path d="M214 230L231 182L257 166Q260 192 289 159Q336 169 339 230Z" fill={red} stroke={red} />
      <path
        d="M223 215L216 204Q208 203 205 199L201 192Q200 189 203 187L191 190C186 191 184 186 189 184L208 177Q216 175 222 182L230 197L236 206Z"
        fill={paper}
      />
      <path d="M203 187L209 186L212 189M203 193L209 192L211 195" strokeWidth="1.35" />
      <path d="M229 230L217 211L234 201L259 230Z" fill={red} stroke={white} />
      <path d="M221 217L239 207M294 229L300 202" stroke={white} />
      <path d="M144 145Q147 147 150 145M246 145Q249 147 252 145" />
      <path d="M139 131h1M253 131h1" strokeWidth="3" />
      <path
        d="M108 78V48Q108 36 121 36H192Q204 36 204 48V74Q204 85 192 85H159L142 98V85H121Q108 85 108 78Z"
        fill={paper}
      />
      {[137, 156, 175].map((x) => (
        <circle key={x} cx={x} cy="61" r="4" fill={ink} />
      ))}
      <path
        d="M215 63Q215 52 226 52H267Q278 52 278 63V84Q278 94 267 94H250V104L237 94H226Q215 94 215 84Z"
        fill={red}
        stroke="none"
      />
      <path d="M237 73L244 80L257 66" stroke={white} strokeWidth="3" />
    </>
  )
}

function Pocket() {
  return (
    <>
      <path d="M45 260H358M120 270H212" stroke={mid} />
      <rect x="133" y="23" width="128" height="237" rx="22" fill={ink} />
      <rect x="139" y="28" width="116" height="226" rx="18" fill={paper} />
      <path d="M177 36H218" strokeWidth="6" />
      <path
        fill={shade}
        stroke="none"
        d="M146 76L178 60L210 76L248 60V203L210 219L178 203L146 219Z"
      />
      <path
        stroke={paper}
        strokeWidth="6"
        d="M146 119L248 167M146 185L248 124M185 63L152 206M236 66L202 217"
      />
      <path
        d="M165 189L187 167L175 155L208 128"
        stroke={red}
        strokeWidth="3"
        strokeDasharray="3 7"
      />
      <circle cx="165" cy="189" r="4" fill={red} stroke="none" />
      <Pin x={209} y={132} size={0.8} />
      <path d="M179 242H215" strokeWidth="3" />
      <path d="M286 48L299 33M294 66L312 61M282 82L298 88" stroke={red} strokeWidth="3" />
      <g transform="translate(108 259) scale(.65)">
        <Tree />
      </g>
      <g transform="translate(80 259) scale(.4)">
        <Tree />
      </g>
      <ellipse cx="310" cy="264" rx="65" ry="5" fill={shade} stroke="none" />
      <g transform="translate(235 158) scale(1.08)">
        <SmilingDog />
      </g>
    </>
  )
}

const scenes = {
  library: Library,
  levels: Levels,
  route: Route,
  events: Events,
  community: Community,
  pocket: Pocket,
}

export type SceneName = keyof typeof scenes

export function WelcomeArt({ scene }: { scene: SceneName }) {
  const Scene = scenes[scene]
  return (
    <svg
      className="welcome-art"
      viewBox="0 0 400 300"
      aria-hidden="true"
      stroke={ink}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <Scene />
    </svg>
  )
}

/** Versión compacta del perrito de la bienvenida para «Sobre nosotros». */
export function AboutDogArt() {
  return (
    <svg
      className="about-dog-art"
      viewBox="0 0 240 122"
      aria-hidden="true"
      stroke={ink}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path d="M22 108H218M68 115H136" stroke={mid} />
      <ellipse cx="122" cy="110" rx="52" ry="4" fill={shade} stroke="none" />
      <g transform="translate(36 105) scale(.42)">
        <Tree />
      </g>
      <g transform="translate(192 106) scale(.34)">
        <Tree />
      </g>
      <g transform="translate(172 90) scale(.62)">
        <Pin x={0} y={0} />
      </g>
      <g transform="translate(64 13) scale(.96)">
        <SmilingDog />
      </g>
    </svg>
  )
}

/** Versión con el perrito apenado para avisos de retiro, rechazo o pin no disponible. */
export function SadDogArt() {
  return (
    <svg
      className="about-dog-art"
      viewBox="0 0 240 122"
      aria-hidden="true"
      stroke={ink}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path d="M22 108H218M68 115H136" stroke={mid} />
      <ellipse cx="122" cy="110" rx="52" ry="4" fill={shade} stroke="none" />
      <g transform="translate(36 105) scale(.42)">
        <Tree />
      </g>
      <g transform="translate(192 106) scale(.34)">
        <Tree />
      </g>
      <g transform="translate(172 92) scale(.6)">
        <MutedPin x={0} y={0} />
      </g>
      <g transform="translate(64 13) scale(.96)">
        <SadDog />
      </g>
    </svg>
  )
}
