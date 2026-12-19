import type { Metadata } from 'next'; import './style.css';
export const metadata:Metadata={title:'AgentSphere — Governed AI for every team',description:'Build useful AI agents on a foundation of tenant isolation, human approval, and measurable limits.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
