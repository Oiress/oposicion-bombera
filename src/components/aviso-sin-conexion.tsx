import { Aviso } from './aviso'

/** Lo que se ve si la web se ha compilado sin las variables de Supabase. */
export function AvisoSinConexion() {
  return (
    <Aviso titulo="Web sin conexión a los datos">
      <p>
        Esta copia de la web se ha publicado sin la configuración de Supabase, así que no puede
        mostrar el temario ni iniciar sesión.
      </p>
      <p className="text-sm">
        Hay que definir NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY y volver a
        publicar (ver el README).
      </p>
    </Aviso>
  )
}
