import { createContext, useContext, useState, type ReactNode } from 'react'
import { newBuyer } from './buyer'
import type { Loan } from './math'

// Keep answers above the route switch, never in browser storage or history state.
function useJourneyState() {
  const [buyer, update] = useState(newBuyer)
  const [step, go] = useState(0)
  const [calculation, remember] = useState<Loan | null>(null)
  const [seller, setSeller] = useState<{ step: number; answers: string[][] }>({ step: 0, answers: [] })
  return { buyer, update, step, go, calculation, remember, seller, setSeller }
}
const Journey = createContext<ReturnType<typeof useJourneyState> | null>(null)
export function JourneyProvider({ children }: { children: ReactNode }) {
  return <Journey.Provider value={useJourneyState()}>{children}</Journey.Provider>
}
export const useJourney = () => useContext(Journey)!
