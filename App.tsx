
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import './App.css'

type Row = Record<string, any>

const money = (n: number) =>
  Number(n || 0).toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS'
  })

const states: Record<string, string> = {
  open: 'Abierta',
  accepted: 'Aceptada',
  pending: 'Pendiente',
  rejected: 'Rechazada',
  confirmed: 'Confirmado',
  preparing: 'En preparación',
  ready: 'Listo para entregar',
  delivered: 'Entregado'
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Row | null>(null)
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('consumer')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [requests, setRequests] = useState<Row[]>([])
  const [offers, setOffers] = useState<Row[]>([])
  const [orders, setOrders] = useState<Row[]>([])
  const [stores, setStores] = useState<Row[]>([])
  const [users, setUsers] = useState<Row[]>([])
  const [commission, setCommission] = useState(3)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [budget, setBudget] = useState('')
  const [city, setCity] = useState('Rosario')
  const [storeName, setStoreName] = useState('')
  const [address, setAddress] = useState('')
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [payment, setPayment] = useState('Efectivo')
  const [delivery, setDelivery] = useState('Retiro en local')
  const [location, setLocation] = useState<{
    latitude: number
    longitude: number
  } | null>(null)
  const [busy, setBusy] = useState(false)

  const myStore = stores.find(s => s.owner_id === session?.user.id)

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      setSession(data.session)
      if (error) setNotice(error.message)
      setLoading(false)
    })

    const { data } = supabase.auth.onAuthStateChange(
      (_event, current) => {
        setSession(current)
        setLoading(false)
      }
    )

    return () => data.subscription.unsubscribe()
  }, [])

  async function refresh() {
    const results = await Promise.all([
      supabase.from('profiles').select('*'),
      supabase.from('requests').select('*')
        .order('created_at', { ascending: false }),
      supabase.from('offers').select('*')
        .order('total', { ascending: true }),
      supabase.from('orders').select('*')
        .order('created_at', { ascending: false }),
      supabase.from('supermarkets').select('*'),
      supabase.from('settings').select('*').single()
    ])

    const failure = results.find(r => r.error)
    if (failure?.error) setNotice(failure.error.message)

    setUsers(results[0].data || [])
    setProfile(
      (results[0].data || []).find(
        p => p.id === session?.user.id
      ) || null
    )
    setRequests(results[1].data || [])
    setOffers(results[2].data || [])
    setOrders(results[3].data || [])
    setStores(results[4].data || [])
    if (results[5].data) {
      setCommission(Number(results[5].data.commission_rate))
    }
  }

  useEffect(() => {
    if (!session) {
      setProfile(null)
      setUsers([])
      setRequests([])
      setOffers([])
      setOrders([])
      setStores([])
      return
    }

    void refresh()

    const channel = supabase.channel('bidora-live')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'requests'
      }, () => void refresh())
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'offers'
      }, () => void refresh())
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'orders'
      }, () => void refresh())
      .subscribe()

    const timer = window.setInterval(
      () => void refresh(), 8000
    )

    return () => {
      window.clearInterval(timer)
      void supabase.removeChannel(channel)
    }
  }, [session?.user.id])

  async function authenticate() {
    setNotice('')
    setBusy(true)

    try {
      if (register) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name, role }
          }
        })

        if (error) throw error

        if (!data.session) {
          setNotice('Revisá tu correo para confirmar la cuenta.')
        }
      } else {
        const { error } = await supabase.auth
          .signInWithPassword({ email, password })

        if (error) throw error
      }
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function publishRequest() {
    if (!title.trim() || !description.trim()) {
      setNotice('Completá el título y la lista de productos.')
      return
    }

    if (budget && (!Number.isFinite(Number(budget)) ||
      Number(budget) < 0)) {
      setNotice('Ingresá un presupuesto válido.')
      return
    }

    setBusy(true)

    const { error } = await supabase.from('requests').insert({
      consumer_id: session?.user.id,
      title: title.trim(),
      description: description.trim(),
      budget: budget ? Number(budget) : null,
      city,
      status: 'open'
    })

    setBusy(false)

    if (error) return setNotice(error.message)

    setTitle('')
    setDescription('')
    setBudget('')
    setNotice('¡Solicitud publicada correctamente!')
    await refresh()
  }

  function getLocation() {
    if (!navigator.geolocation) {
      setNotice('Geolocalización no disponible.')
      return
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        })
        setNotice('Ubicación obtenida correctamente.')
      },
      () => setNotice('No se pudo obtener la ubicación.')
    )
  }

  function distance(store?: Row) {
    if (!location || !store ||
      store.latitude == null ||
      store.longitude == null) return ''

    const rad = Math.PI / 180
    const a =
      Math.sin((store.latitude - location.latitude) * rad / 2) ** 2 +
      Math.cos(location.latitude * rad) *
      Math.cos(store.latitude * rad) *
      Math.sin((store.longitude - location.longitude) * rad / 2) ** 2

    return (6371 * 2 * Math.asin(
      Math.sqrt(Math.min(1, a))
    )).toFixed(1) + ' km'
  }

  async function createStore() {
    if (!storeName.trim()) {
      return setNotice('Ingresá el nombre comercial.')
    }

    setBusy(true)

    const { error } = await supabase.from('supermarkets').insert({
      owner_id: session?.user.id,
      name: storeName,
      address,
      city,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      active: true
    })

    setBusy(false)

    if (error) return setNotice(error.message)

    setNotice('Supermercado registrado.')
    await refresh()
  }

  async function sendOffer(requestId: string) {
    const total = Number(prices[requestId])

    if (!myStore || !Number.isFinite(total) || total <= 0) {
      return setNotice('Ingresá un importe válido.')
    }

    setBusy(true)

    const { error } = await supabase.from('offers').insert({
      request_id: requestId,
      supermarket_id: myStore.id,
      total,
      delivery,
      status: 'pending'
    })

    setBusy(false)

    if (error) return setNotice(error.message)

    setNotice('¡Oferta enviada al consumidor!')
    await refresh()
  }

  async function acceptOffer(id: string) {
    if (!window.confirm('¿Confirmás esta compra? El pago es simulado.')) {
      return
    }

    setBusy(true)

    const { error } = await supabase.rpc('accept_offer', {
      p_offer_id: id,
      p_payment_method: payment
    })

    setBusy(false)

    if (error) return setNotice(error.message)

    setNotice('¡Compra confirmada! Pago demostrativo.')
    await refresh()
  }

  async function updateOrder(id: string, status: string) {
    setBusy(true)

    const { error } = await supabase.rpc('update_order_status', {
      p_order_id: id,
      p_status: status
    })

    setBusy(false)

    if (error) return setNotice(error.message)

    setNotice('Estado del pedido actualizado.')
    await refresh()
  }

  async function saveCommission() {
    const { error } = await supabase.from('settings')
      .update({ commission_rate: commission }).eq('id', 1)

    setNotice(error ? error.message : 'Comisión actualizada.')
    await refresh()
  }

  async function toggleStore(store: Row) {
    const { error } = await supabase.from('supermarkets')
      .update({ active: !store.active }).eq('id', store.id)

    setNotice(error ? error.message : 'Comercio actualizado.')
    await refresh()
  }

  function storeLabel(id: string) {
    return stores.find(s => s.id === id)?.name || 'Supermercado'
  }

  function renderOrders() {
    const next: Record<string, string> = {
      confirmed: 'preparing',
      preparing: 'ready',
      ready: 'delivered'
    }

    return (
      <section className="panel">
        <h2>Gestión de pedidos</h2>

        {!orders.length && <p>Todavía no hay pedidos.</p>}

        {orders.map(order => (
          <article className="item" key={order.id}>
            <div className="between">
              <strong>{storeLabel(order.supermarket_id)}</strong>
              <span className="tag">{states[order.status]}</span>
            </div>

            <h3>{money(order.total)}</h3>
            <p>Pedido #{order.id.slice(0, 8)}</p>
            <p>Medio de pago: {order.payment_method}</p>
            <small>Pago demostrativo · Sin cobro real</small>

            {profile?.role === 'admin' && (
              <p>Comisión: {money(order.commission)}</p>
            )}

            {profile?.role !== 'consumer' && next[order.status] && (
              <button
                disabled={busy}
                onClick={() => updateOrder(
                  order.id, next[order.status]
                )}
              >
                {states[next[order.status]]}
              </button>
            )}
          </article>
        ))}
      </section>
    )
  }

  if (loading) {
    return <div className="center">Cargando BIDORA...</div>
  }

  if (!session) {
    return (
      <main className="landing">
        <section className="hero">
          <div className="logo">BID<span>ORA</span></div>
          <div className="eyebrow">SMART REVERSE MARKETPLACE</div>

          <h1>El mercado compite por vos.</h1>

          <p>Publicá tu lista de compras y recibí las mejores
            ofertas de supermercados.</p>

          <div className="features">
            <span>✓ Comprá mejor</span>
            <span>✓ Compará ofertas</span>
            <span>✓ Ahorrá dinero</span>
          </div>

          <small>Rosario, Argentina · Supabase Hackathon</small>
        </section>

        <form className="auth panel" onSubmit={e => {
          e.preventDefault()
          void authenticate()
        }}>
          <h2>{register ? 'Crear cuenta' : 'Iniciar sesión'}</h2>

          {register && <>
            <label>Nombre completo</label>
            <input value={name} required
              onChange={e => setName(e.target.value)} />

            <label>Tipo de cuenta</label>
            <select value={role}
              onChange={e => setRole(e.target.value)}>
              <option value="consumer">Consumidor</option>
              <option value="supermarket">Supermercado</option>
            </select>
          </>}

          <label>Correo electrónico</label>
          <input type="email" required value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="usuario@email.com" />

          <label>Contraseña</label>
          <input type="password" required minLength={6}
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres" />

          <button disabled={busy} type="submit">
            {busy ? 'Procesando...' :
              register ? 'Registrarme' : 'Ingresar'}
          </button>

          <button type="button" className="secondary"
            onClick={() => {
              setRegister(!register)
              setNotice('')
            }}>
            {register ? 'Ya tengo cuenta' : 'Crear una cuenta'}
          </button>

          {notice && <div className="notice">{notice}</div>}
        </form>
      </main>
    )
  }

  return (
    <>
      <header>
        <div>
          <div className="logo">BID<span>ORA</span></div>
          <small>SMART REVERSE MARKETPLACE</small>
        </div>

        <div className="headerActions">
          <button className="secondary"
            onClick={() => void refresh()}>Actualizar</button>
          <button className="secondary" onClick={async () => {
            await supabase.auth.signOut()
            setNotice('')
          }}>Salir</button>
        </div>
      </header>

      <main className="dashboard">
        <div className="welcome">
          <div className="eyebrow">PLATAFORMA BIDORA</div>
          <h1>Hola, {profile?.full_name || 'Usuario'}</h1>
          <p>
            {profile?.role === 'consumer' && 'Panel del consumidor'}
            {profile?.role === 'supermarket' && 'BIDORA Business'}
            {profile?.role === 'admin' && 'BIDORA Control Center'}
          </p>
        </div>

        {notice && <div className="notice"
          onClick={() => setNotice('')}>{notice}</div>}

        {!profile && <p>Cargando perfil...</p>}

        {profile?.role === 'consumer' && <>
          <div className="stats">
            <div className="metric">
              <small>Mis solicitudes</small>
              <strong>{requests.length}</strong>
            </div>
            <div className="metric">
              <small>Ofertas recibidas</small>
              <strong>{offers.length}</strong>
            </div>
            <div className="metric">
              <small>Pedidos</small>
              <strong>{orders.length}</strong>
            </div>
          </div>

          <section className="panel">
            <h2>Nueva lista de compras</h2>

            <label>Nombre de la solicitud</label>
            <input value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Compra semanal" />

            <label>Productos y cantidades</label>
            <textarea rows={5} value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder={'3 litros de leche\n2 kg de arroz\n1 litro de aceite'} />

            <label>Presupuesto máximo (opcional)</label>
            <input type="number" min="0" value={budget}
              onChange={e => setBudget(e.target.value)}
              placeholder="25000" />

            <label>Ciudad</label>
            <input value={city}
              onChange={e => setCity(e.target.value)} />

            <div className="actions">
              <button className="secondary" onClick={getLocation}>
                {location ? 'Ubicación obtenida' : 'Mi ubicación'}
              </button>
              <button disabled={busy} onClick={publishRequest}>
                Publicar solicitud
              </button>
            </div>
          </section>

          <section className="panel">
            <h2>Mis solicitudes y ofertas</h2>
            <label>Medio de pago preferido</label>
            <select value={payment}
              onChange={e => setPayment(e.target.value)}>
              <option>Efectivo</option>
              <option>Mercado Pago</option>
              <option>Transferencia</option>
              <option>Tarjeta de credito</option>
              <option>Tarjeta de debito</option>
            </select>

            <small>Todos los pagos son simulados.</small>

            {requests.map(request => {
              const bids = offers.filter(
                o => o.request_id === request.id
              )

              return (
                <article className="item" key={request.id}>
                  <div className="between">
                    <h3>{request.title}</h3>
                    <span className="tag">
                      {states[request.status]}
                    </span>
                  </div>

                  <p className="description">{request.description}</p>
                  <small>{request.city} · {bids.length} ofertas</small>

                  {!bids.length && <p>Esperando cotizaciones...</p>}

                  {bids.map((offer, index) => (
                    <div className="offer" key={offer.id}>
                      <strong>{storeLabel(offer.supermarket_id)}</strong>
                      {index === 0 && request.status === 'open' &&
                        <span className="tag">Mejor precio</span>}
                      <h2>{money(offer.total)}</h2>
                      <p>{offer.delivery} · {
                        distance(stores.find(
                          s => s.id === offer.supermarket_id
                        ))
                      }</p>

                      {request.status === 'open' &&
                        offer.status === 'pending' &&
                        <button disabled={busy}
                          onClick={() => acceptOffer(offer.id)}>
                          Aceptar oferta
                        </button>}
                    </div>
                  ))}
                </article>
              )
            })}
          </section>

          {renderOrders()}
        </>}

        {profile?.role === 'supermarket' && <>
          {!myStore ? (
            <section className="panel">
              <h2>Registrar supermercado</h2>
              <input placeholder="Nombre comercial"
                value={storeName}
                onChange={e => setStoreName(e.target.value)} />
              <input placeholder="Dirección"
                value={address}
                onChange={e => setAddress(e.target.value)} />
              <input placeholder="Ciudad"
                value={city}
                onChange={e => setCity(e.target.value)} />

              <button className="secondary" onClick={getLocation}>
                {location ? 'Ubicación obtenida' : 'Ubicar comercio'}
              </button>
              <button disabled={busy} onClick={createStore}>
                Registrar comercio
              </button>
            </section>
          ) : <>
            <h2>{myStore.name}</h2>

            <div className="stats">
              <div className="metric">
                <small>Solicitudes disponibles</small>
                <strong>{requests.filter(
                  r => r.status === 'open'
                ).length}</strong>
              </div>
              <div className="metric">
                <small>Mis ofertas</small>
                <strong>{offers.length}</strong>
              </div>
              <div className="metric">
                <small>Ventas confirmadas</small>
                <strong>{money(orders.reduce(
                  (sum, o) => sum + Number(o.total), 0
                ))}</strong>
              </div>
            </div>

            <section className="panel">
              <h2>Oportunidades comerciales</h2>

              <label>Modalidad de entrega</label>
              <select value={delivery}
                onChange={e => setDelivery(e.target.value)}>
                <option>Retiro en local</option>
                <option>Envío a domicilio incluido</option>
              </select>

              {requests.filter(r => r.status === 'open').map(r => {
                const sent = offers.find(
                  o => o.request_id === r.id &&
                    o.supermarket_id === myStore.id
                )

                return (
                  <article className="item" key={r.id}>
                    <h3>{r.title}</h3>
                    <p className="description">{r.description}</p>
                    <p>Ciudad: {r.city}</p>
                    {r.budget != null &&
                      <p>Presupuesto: {money(r.budget)}</p>}

                    {sent ? (
                      <div className="tag">
                        Oferta enviada: {money(sent.total)}
                      </div>
                    ) : <>
                      <input type="number" min="1"
                        placeholder="Precio total en ARS"
                        value={prices[r.id] || ''}
                        onChange={e => setPrices(old => ({
                          ...old, [r.id]: e.target.value
                        }))} />
                      <button disabled={busy || !myStore.active}
                        onClick={() => sendOffer(r.id)}>
                        Enviar oferta
                      </button>
                    </>}
                  </article>
                )
              })}
            </section>

            {renderOrders()}
          </>}
        </>}

        {profile?.role === 'admin' && <>
          <div className="stats">
            <div className="metric">
              <small>Consumidores</small>
              <strong>{users.filter(
                u => u.role === 'consumer'
              ).length}</strong>
            </div>
            <div className="metric">
              <small>Supermercados</small>
              <strong>{stores.length}</strong>
            </div>
            <div className="metric">
              <small>Operaciones</small>
              <strong>{orders.length}</strong>
            </div>
            <div className="metric">
              <small>Volumen comercial</small>
              <strong>{money(orders.reduce(
                (sum, o) => sum + Number(o.total), 0
              ))}</strong>
            </div>
            <div className="metric">
              <small>Comisiones simuladas</small>
              <strong>{money(orders.reduce(
                (sum, o) => sum + Number(o.commission), 0
              ))}</strong>
            </div>
          </div>

          <section className="panel">
            <h2>Configuración comercial</h2>
            <label>Comisión por operación (%)</label>
            <input type="number" min="0" max="100"
              step="0.5" value={commission}
              onChange={e => setCommission(Number(e.target.value))} />
            <button onClick={saveCommission}>Guardar comisión</button>
          </section>

          <section className="panel">
            <h2>Administración de supermercados</h2>
            {stores.map(store => (
              <article className="item" key={store.id}>
                <h3>{store.name}</h3>
                <p>{store.city} · {store.address}</p>
                <button onClick={() => toggleStore(store)}>
                  {store.active ? 'Suspender' : 'Habilitar'}
                </button>
              </article>
            ))}
          </section>

          <section className="panel">
            <h2>Usuarios registrados</h2>
            {users.map(user => (
              <div className="between item" key={user.id}>
                <strong>{user.full_name}</strong>
                <span className="tag">{user.role}</span>
              </div>
            ))}
          </section>

          {renderOrders()}
        </>}
      </main>

      <footer>
        BIDORA © 2026 · Powered by Supabase · Versión Hackathon
      </footer>
    </>
  )
}

export default App
