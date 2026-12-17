import { createContext, useContext, useState, type ReactNode, type SetStateAction } from 'react'
import { newBuyer, type Buyer } from './buyer'
import { emptyAlternative, emptyProceeds, emptySale } from './proceeds'
import type { Loan } from './math'

export type Calculation = { terms: Loan; lockedDown: number | null }
// Plans, contact handoff and calculator scenarios live above the route
// switch. Neither local storage nor navigation history receives answers.
function useJourneyState() {
  const [buyer, setBuyer] = useState(newBuyer)
  const [step, go] = useState(0)
  const [calculation, remember] = useState<{ loan: Loan; backTo: string } | null>(null)
  const [drafts, edit] = useState<Record<string, Calculation>>({})
  const [seller, setSeller] = useState(emptySale)
  const [saleStep, goSale] = useState(0)
  const [saleCosts, setSaleCosts] = useState(emptyProceeds)
  const [alternative, compare] = useState(emptyAlternative)
  const [comparison, pick] = useState<string[]>([])
  const update = (value: SetStateAction<Buyer>) => {
    setBuyer(value)
    // An applied change invalidates every older what-if calculation.
    edit({})
    remember(null)
  }
  const active = step === 8 ? buyer : undefined
  return {
    buyer,
    update,
    step,
    go,
    active,
    calculation,
    remember,
    drafts,
    edit,
    seller,
    setSeller,
    saleStep,
    goSale,
    saleCosts,
    setSaleCosts,
    alternative,
    compare,
    comparison,
    pick,
  }
}
const Journey = createContext<ReturnType<typeof useJourneyState> | null>(null)
export function JourneyProvider({ children }: { children: ReactNode }) {
  return <Journey.Provider value={useJourneyState()}>{children}</Journey.Provider>
}
export const useJourney = () => useContext(Journey)!
