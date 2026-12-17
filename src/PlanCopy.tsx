import { Printer } from 'lucide-react'
import { type ReactNode } from 'react'

export function PrintPlan() {
  return (
    <button className="lineLink printPlan" onClick={() => window.print()}>
      <Printer size={16} /> Print or save plan
    </button>
  )
}

// The printed sheet reuses the exact budget, next steps and contact information
// shown on screen. Nothing is posted to generate a copy.
export function PrintFacts({ children }: { children: ReactNode }) {
  return (
    <div className="printFacts">
      <div>{children}</div>
      <div>
        <b>Russ Realty Group</b>
        <br />
        417-501-5311 · russ@yourpropertyagency.com
        <br />
        The Agency Real Estate · 417-507-2877
      </div>
    </div>
  )
}
