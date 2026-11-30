// A small, self-contained illustration; no remote images or animation runtime.
export default function ScanIllustration() {
    return <svg className="ocr-scan-art" viewBox="0 0 240 150" fill="none" aria-hidden="true">
        <ellipse cx="120" cy="135" rx="91" ry="6" fill="currentColor" opacity=".05"/>
        <g className="ocr-art-photo">
            <rect x="30" y="27" width="90" height="105" rx="12" fill="var(--ocr-art-paper)" stroke="currentColor" strokeOpacity=".35"/>
            <rect x="40" y="38" width="70" height="61" rx="6" fill="currentColor" opacity=".08"/>
            <circle cx="90" cy="55" r="7" fill="currentColor" opacity=".5"/>
            <path d="m44 91 20-25 15 16 10-11 17 20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M44 111h45m-45 8h28" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".3"/>
        </g>
        <path d="M119 76h23m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".5"/>
        <g className="ocr-art-text">
            <rect x="151" y="37" width="65" height="86" rx="10" fill="var(--ocr-art-paper)" stroke="currentColor" strokeOpacity=".4"/>
            <path d="M164 57h37m-37 10h29m-29 10h37m-37 10h20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".5"/>
            <circle cx="202" cy="112" r="15" fill="var(--ocr-accent)"/>
            <path d="m195 112 5 5 9-10" stroke="var(--ocr-art-paper)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        </g>
        <g className="ocr-art-scanner">
            <rect x="20" y="46" width="111" height="26" rx="9" fill="var(--ocr-accent)"/>
            <path d="M38 55v7m10-7v7" stroke="var(--ocr-art-paper)" strokeWidth="3" strokeLinecap="round"/>
            <path d="M58 58h56" stroke="var(--ocr-art-paper)" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round"/>
        </g>
        <path className="ocr-art-spark" d="m139 14 2 7 7 2-7 2-2 7-2-7-7-2 7-2zM16 103l1 4 4 1-4 1-1 4-1-4-4-1 4-1z" fill="currentColor" opacity=".6"/>
    </svg>;
}
