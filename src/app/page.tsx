import { Emblema } from '@/components/identidad/emblema'
import { Pie } from '@/components/identidad/pie'
import { SelectorOposicion } from '@/components/oposiciones/selector-oposicion'

export default function HomePage() {
  return (
    <div className="banda-marina flex min-h-[calc(100vh-4rem)] flex-col">
      <section className="container mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-12 sm:pt-14">
        <div className="mb-10 flex flex-col items-center text-center sm:mb-12">
          <Emblema className="mb-6 h-24 w-[5.4rem]" />
          <div className="flex w-fit flex-col">
            <div className="franja-peligro-fina" aria-hidden="true" />
            <p className="rounded-sm bg-marino-profundo px-5 py-2 font-heading text-sm font-black tracking-[0.06em] text-ambar uppercase sm:text-base">
              Oposiciones bombero/a
            </p>
            <div className="franja-peligro-fina" aria-hidden="true" />
          </div>
          <h1 className="titulo-fuego mt-7 text-[clamp(2.25rem,7vw,3.75rem)]">Elige tu oposición</h1>
          <p className="mt-5 max-w-xl text-base text-white/90 sm:text-lg">
            Temario, trucos y test de cada convocatoria
          </p>
        </div>
        <SelectorOposicion />
      </section>
      <Pie llamas izquierda="Oposiciones a bombero/a · Temario de estudio" derecha="Consorcio · Alicante · AENA" />
    </div>
  )
}
