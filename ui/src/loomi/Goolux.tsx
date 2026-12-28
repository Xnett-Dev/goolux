// Draw paths only. All events, timing preferences and settings come from the shared activity settings.
import type { CSSProperties, Ref } from 'react'
import { BRAND, NAME } from '../brand'
import './goolux.css'
export function GooluxFace({ visual, micro, paint }: { visual: string; micro: boolean; paint: string }) {
  switch (visual) {
    case 'idle': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 10h2v2h-2ZM18 10h2v2h-2Z"/>
      </g>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#0530c8" stroke="#0530c8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 36Q60 25 74 32M83 31Q94 24 105 36" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-look" transform="translate(0 0)">
      <g transform="translate(0 0)">
      <circle cx="76" cy="79" r="4.8"/>
      <circle cx="97" cy="81" r="4.8"/>
      </g>
      </g>
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 255C52 242 90 263 121 251C91 273 58 251 23 265Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    case 'thinking': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 6h2v2h-2ZM18 6h2v2h-2Z"/>
      </g>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#0530c8" stroke="#0530c8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M49 33Q59 23 74 30M83 29Q94 19 105 29" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-look" transform="translate(0 0)">
      <g transform="translate(-2 -10)">
      <circle cx="76" cy="79" r="4.8"/>
      <circle cx="97" cy="81" r="4.8"/>
      </g>
      </g>
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 255C52 242 90 263 121 251C91 273 58 251 23 265Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    case 'waiting': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 10h2v2h-2ZM18 10h2v2h-2Z"/>
      </g>
      <circle cx="26" cy="23" r="3" fill="#f59f0a" stroke="#06101d"/>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#f59f0a" stroke="#f59f0a" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 39Q60 30 74 35M85 28Q98 14 109 27" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-look" transform="translate(0 0)">
      <g transform="translate(1 0)">
      <circle cx="76" cy="79" r="4.8"/>
      <circle cx="97" cy="81" r="4.8"/>
      </g>
      </g>
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 255C52 242 90 263 121 251C91 273 58 251 23 265Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    case 'error': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 10h2v2h-2ZM18 10h2v2h-2Z"/>
      </g>
      <path d="M9 3L16 6L22 2" fill="none" stroke="#ec5151" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26" cy="23" r="3" fill="#ec5151" stroke="#06101d"/>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#ec5151" stroke="#ec5151" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 32L77 42M86 39L107 21" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-look" transform="translate(0 0)">
      <g transform="translate(0 -3)">
      <circle cx="76" cy="79" r="4.8"/>
      <circle cx="97" cy="81" r="4.8"/>
      </g>
      </g>
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 259Q73 238 125 259Q75 251 26 267Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    case 'working': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 10h2v2h-2ZM18 10h2v2h-2Z"/>
      </g>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#0530c8" stroke="#0530c8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 36Q60 25 74 32M83 31Q94 24 105 36" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-look" transform="translate(0 0)">
      <g transform="translate(0 0)">
      <circle cx="76" cy="79" r="4.8"/>
      <circle cx="97" cy="81" r="4.8"/>
      </g>
      </g>
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 255C52 242 90 263 121 251C91 273 58 251 23 265Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    case 'learning': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 6h2v2h-2ZM18 6h2v2h-2Z"/>
      </g>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#0530c8" stroke="#0530c8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M49 33Q59 23 74 30M83 29Q94 19 105 29" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-look" transform="translate(0 0)">
      <g transform="translate(-2 -10)">
      <circle cx="76" cy="79" r="4.8"/>
      <circle cx="97" cy="81" r="4.8"/>
      </g>
      </g>
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 255C52 242 90 263 121 251C91 273 58 251 23 265Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    case 'completed': return micro ? <><g className="gx-lift" transform="translate(0 0)">
      <path d="M3 6Q5 1 10 2L16 3L19 0Q27 4 26 14L24 20Q28 30 18 32Q8 32 10 26Q2 27 4 23Q6 20 13 20L14 18Q3 21 2 16Q1 12 9 11L8 5Z" fill="#19a9ff" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18C12 20 16 13 19 14L15 21H6Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 24H22Q18 27 9 26Z" fill="#06101d" stroke="none" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink" >
      <path fill="#06101d" d="M8 6Q14 1 16 5Q23 1 24 8V14H8Z"/>
      <path fill="#f2f1ee" d="M10 6H16V12H10ZM18 6H22V12H18Z"/>
      <path fill="#06101d" d="M12 10h2v2h-2ZM18 10h2v2h-2Z"/>
      </g>
      <circle cx="26" cy="23" r="3" fill="#1cc4ff" stroke="#06101d"/>
      </g></> : <><g className="gx-lift" transform="translate(0 0)">
      <g className="gx-tilt" transform="rotate(0 80 160)">
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill="#0530c8" stroke="#0530c8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 3)" className="gx-edge"/>
      <path d="M17 32C35 47 38 10 62 18C79 24 86 30 83 13Q95 22 89 4C112 13 132 40 133 66Q143 59 140 85Q150 79 144 108Q156 103 146 137Q155 135 145 161Q157 159 137 194C124 219 146 245 135 273C125 298 105 313 76 313C42 313 6 293 18 267Q22 260 32 257C-9 255 0 214 37 210Q60 195 55 157C22 155 4 137 21 114Q39 90 71 88C56 68 58 43 48 32C40 32 24 47 17 32Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M135 172Q121 190 137 220Q131 199 148 171Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M50 36Q60 25 74 32M83 31Q94 24 105 36" fill="none" stroke="#061638" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="gx-blink"  fill="#061638">
      <path d="M76 97C64 91 55 66 58 51Q62 31 78 45C85 28 101 38 106 59Q116 105 98 102Z" fill="#f2f1ee" stroke="#061638" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 63Q54 30 78 45Q92 21 105 58Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 45Q87 54 88 99" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M69 78Q73 71 80 78M91 77Q96 69 102 75" fill="none" stroke="#061638" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M53 156C85 158 99 109 115 103Q94 83 65 88Q37 91 21 114C5 137 21 156 53 156Z" fill={`url(#${paint})`} stroke="#061638" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M115 103C90 148 73 182 112 214Q66 205 36 210" fill="none" stroke="#061638" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M73 170Q65 192 86 201" fill="none" stroke="#061638" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23 262C49 237 100 285 129 233C101 270 48 234 21 252Z" fill="#061638" stroke="#061638" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M39 111Q45 103 58 101M31 120L33 117M19 233Q28 222 47 221M35 279Q39 273 47 272" fill="none" stroke="#7fdcff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g></>
    default: return <GooluxFace visual="idle" micro={micro} paint={paint} />
  }
}

export function GooluxPaint({ paint }: { paint: string }) {
  return (<defs>
      <linearGradient id={paint} x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stopColor={BRAND.colors.mark[1]}/>
      <stop offset=".55" stopColor={BRAND.colors.mark[2]}/>
      <stop offset="1" stopColor={BRAND.colors.mark[3]}/>
      </linearGradient>
      </defs>)
}

// The reserved cursor space keeps the six original outline paths stationary during activity.
export function GooluxBanner({ visual, motion, paint, intensity, style, ref, face }: {
  visual: string; motion: boolean; paint: string; intensity: string; style: CSSProperties; ref: Ref<SVGSVGElement>; face: boolean
}) {
  return <svg className="gx gx-banner" role="img" aria-label={NAME} viewBox={face ? '0 0 1180 400' : '202 0 978 400'}
      ref={ref} style={style} data-intensity={intensity} data-visual={visual} data-motion={motion ? 'on' : 'off'}>
    {face && <>
      <GooluxPaint paint={paint} />
      <g transform="translate(47 43) scale(.8)"><GooluxFace visual={visual} micro={false} paint={paint} /></g>
    </>}
    <g transform="translate(216 299)"><g fill="var(--brand-ink)" fillRule="evenodd">
      <path transform="translate(0 0)" d="M103 -138Q83 -150 65 -148C28 -148 0 -117 0 -76C0 -34 28 -5 65 -5Q88 -5 103 -17C102 12 75 19 44 10Q31 6 26 15L17 33Q13 42 24 47C76 71 149 51 149 -14V-133Q149 -146 135 -146H117Q106 -146 103 -138ZM47 -76A28 28 0 1 0 103 -76A28 28 0 1 0 47 -76"/>
      <path transform="translate(158 0)" d="M0 -74A74 74 0 1 0 148 -74A74 74 0 1 0 0 -74M46 -74A28 28 0 1 0 102 -74A28 28 0 1 0 46 -74"/>
      <path transform="translate(314 0)" d="M0 -74A74 74 0 1 0 148 -74A74 74 0 1 0 0 -74M46 -74A28 28 0 1 0 102 -74A28 28 0 1 0 46 -74"/>
      <path transform="translate(473 0)" d="M0 -184Q0 -198 15 -198H33Q48 -198 48 -184V-14Q48 0 33 0H15Q0 0 0 -14Z"/>
      <path transform="translate(534 0)" d="M0 -132Q0 -146 14 -146H34Q48 -146 48 -132V-67C48 -38 93 -38 93 -67V-132Q93 -146 107 -146H127Q141 -146 141 -132V-68C141 23 0 23 0 -68Z"/>
      <path transform="translate(680 0)" d="M6 -126Q-6 -146 15 -146H42Q53 -146 59 -137L78 -109L98 -137Q104 -146 115 -146H140Q162 -146 149 -126L107 -74L151 -19Q165 0 142 0H114Q103 0 97 -10L77 -39L57 -10Q51 0 40 0H13Q-9 0 4 -19L48 -74Z"/>
      </g></g>
    {motion && (visual === 'thinking' || visual === 'working') &&
      <rect className="gx-cursor" x="1068" y="277" width="69" height="22" rx="10" fill="#19a9ff" />}
  </svg>
}
