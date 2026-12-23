import {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { newBuyer, type Buyer } from './buyer'
import { emptyAlternative, emptyProceeds, emptySale } from './proceeds'
import type { Loan } from './math'
import type { PlanLoan } from './planCosts'
import type { ProgramQuote } from './assistance'
import snapshot from './market.json' with { type: 'json' }
import { latestSurvey, oldSurvey, withRate } from './rates'

function useMarket() {
  const [market, set] = useState(snapshot)
  const [asOf, setAsOf] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let lastRequest = 0
    async function refresh() {
      if (Date.now() - lastRequest < 3600000) return
      lastRequest = Date.now()
      setAsOf(lastRequest)
      try {
        const response = await fetch('/market.json', { signal: controller.signal, cache: 'no-cache' })
        if (!response.ok) return
        const data = await response.json()
        set((previous) => ({
          ...(data?.fhfa?.points?.length === 5 &&
          data?.hud?.offices?.length &&
          data.census &&
          data.cfpb &&
          data.fed
            ? data
            : previous),
          pmms: latestSurvey(previous.pmms, data?.pmms),
        }))
      } catch {
        // Keep the last dated snapshot when offline.
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return { market, savedSurvey: oldSurvey(market.pmms, asOf) }
}

export type Calculation = { terms: PlanLoan }
export const calculatorKey = (view: string, plan: boolean, price?: number, down?: number) =>
  [view, price, down, plan ? 'plan' : 'standard'].join('-')
// Plans, contact handoff and calculator scenarios live above the route
// switch. Neither local storage nor navigation history receives answers.
function useJourneyState() {
  const { market, savedSurvey } = useMarket()
  const [answers, setBuyer] = useState(newBuyer)
  const buyer = useMemo(
    () => ({ ...answers, terms: withRate(answers.terms, market.pmms) }),
    [answers, market.pmms],
  )
  const standard = useMemo(() => {
    const base = newBuyer()
    return { ...base, terms: withRate(base.terms, market.pmms) }
  }, [market.pmms])
  const [step, go] = useState(0)
  const [calculation, remember] = useState<{ loan: Loan; backTo: string; scope?: string } | null>(null)
  const [aidDraft, saveAid] = useState<{ scope: string; loan: Loan; quote: ProgramQuote } | null>(null)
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
    saveAid(null)
  }
  const active = step === 8 ? buyer : undefined
  return {
    market,
    savedSurvey,
    standard,
    buyer,
    update,
    step,
    go,
    active,
    calculation,
    remember,
    aidDraft,
    saveAid,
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
