
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

const RADIUS_METRES = 20000

function distanceBetween(lat1, lon1, lat2, lon2) {
  const rad = value => value * Math.PI / 180
  const earthRadius = 6371000

  const dLat = rad(lat2 - lat1)
  const dLon = rad(lon2 - lon1)

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) *
    Math.cos(rad(lat2)) *
    Math.sin(dLon / 2) ** 2

  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function money(value) {
  return `₹${Number(value || 0).toFixed(2)}`
}

function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [mode, setMode] = useState('login')
  const [accountType, setAccountType] = useState('customer')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const [activePage, setActivePage] = useState('Dashboard')

  const [organizations, setOrganizations] = useState([])
  const [myOrganizations, setMyOrganizations] = useState([])
  const [doctors, setDoctors] = useState([])
  const [medicines, setMedicines] = useState([])
  const [appointments, setAppointments] = useState([])

  const [organizationName, setOrganizationName] = useState('')
  const [organizationAddress, setOrganizationAddress] = useState('')
  const [organizationCity, setOrganizationCity] = useState('Bengaluru')
  const [organizationPhone, setOrganizationPhone] = useState('')

  const [medicineSearch, setMedicineSearch] = useState('')
  const [medicineName, setMedicineName] = useState('')
  const [medicineDescription, setMedicineDescription] = useState('')
  const [medicinePrice, setMedicinePrice] = useState('')
  const [medicineStock, setMedicineStock] = useState('')

  const [doctorName, setDoctorName] = useState('')
  const [doctorSpecialty, setDoctorSpecialty] = useState('')
  const [doctorQualifications, setDoctorQualifications] = useState('')
  const [doctorFee, setDoctorFee] = useState('')

  const [appointmentHospital, setAppointmentHospital] = useState('')
  const [appointmentDoctor, setAppointmentDoctor] = useState('')
  const [appointmentDate, setAppointmentDate] = useState('')
  const [appointmentReason, setAppointmentReason] = useState('')

  const [location, setLocation] = useState(null)
  const [nearbyHospitals, setNearbyHospitals] = useState([])
  const [locationLoading, setLocationLoading] = useState(false)
  const [locationMessage, setLocationMessage] = useState('')

  const [doctorSearch, setDoctorSearch] = useState('')
  const [hospitalSearch, setHospitalSearch] = useState('')

  useEffect(() => {
    let mounted = true

    async function initialize() {
      const { data, error } = await supabase.auth.getSession()

      if (!mounted) return

      if (error) {
        setError(error.message)
      }

      setSession(data.session)
      setLoading(false)
    }

    initialize()

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession)
      }
    )

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.user) {
      setProfile(null)
      setOrganizations([])
      setMyOrganizations([])
      setDoctors([])
      setMedicines([])
      setAppointments([])
      return
    }

    loadProfile()
  }, [session?.user?.id])

  useEffect(() => {
    if (profile) {
      loadApplicationData()
    }
  }, [profile?.id])

  async function loadProfile() {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .maybeSingle()

    if (error) {
      setError(`Profile: ${error.message}`)
      return
    }

    setProfile(data)
  }

  async function loadApplicationData() {
    setError('')

    const [
      organizationResult,
      ownOrganizationResult,
      doctorResult,
      medicineResult,
      appointmentResult
    ] = await Promise.all([
      supabase
        .from('organizations')
        .select('*')
        .eq('verified', true),

      supabase
        .from('organizations')
        .select('*')
        .eq('owner_id', session.user.id),

      supabase
        .from('doctors')
        .select('*'),

      supabase
        .from('medicines')
        .select('*'),

      supabase
        .from('appointments')
        .select('*')
        .order('appointment_at', { ascending: false })
    ])

    if (organizationResult.error) {
      setError(`Organizations: ${organizationResult.error.message}`)
    } else {
      setOrganizations(organizationResult.data || [])
    }

    if (ownOrganizationResult.error) {
      setError(`Your organization: ${ownOrganizationResult.error.message}`)
    } else {
      setMyOrganizations(ownOrganizationResult.data || [])
    }

    if (doctorResult.error) {
      setError(`Doctors: ${doctorResult.error.message}`)
    } else {
      setDoctors(doctorResult.data || [])
    }

    if (medicineResult.error) {
      setError(`Medicines: ${medicineResult.error.message}`)
    } else {
      setMedicines(medicineResult.data || [])
    }

    if (appointmentResult.error) {
      setError(`Appointments: ${appointmentResult.error.message}`)
    } else {
      setAppointments(appointmentResult.data || [])
    }
  }

  async function handleAuth(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              account_type: accountType
            }
          }
        })

        if (error) throw error

        if (data.session) {
          setMessage('Account created successfully.')
        } else {
          setMessage(
            'Registration submitted. Check your email if confirmation is required, then log in.'
          )
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password
        })

        if (error) throw error

        setMessage('Login successful.')
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleLogout() {
    setBusy(true)
    const { error } = await supabase.auth.signOut()

    if (error) {
      setError(error.message)
    } else {
      setProfile(null)
      setMessage('You have logged out.')
      setActivePage('Dashboard')
    }

    setBusy(false)
  }

  async function registerOrganization(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    try {
      if (!['pharmacy', 'hospital'].includes(profile?.account_type)) {
        throw new Error('Only pharmacy and hospital accounts can register an organization.')
      }

      const { error } = await supabase
        .from('organizations')
        .insert({
          owner_id: session.user.id,
          organization_type: profile.account_type,
          name: organizationName.trim(),
          address: organizationAddress.trim(),
          city: organizationCity.trim(),
          phone: organizationPhone.trim(),
          verified: false
        })

      if (error) throw error

      setOrganizationName('')
      setOrganizationAddress('')
      setOrganizationPhone('')
      setMessage('Organization submitted for verification.')
      await loadApplicationData()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function addMedicine(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    try {
      const pharmacy = myOrganizations.find(
        item => item.organization_type === 'pharmacy'
      )

      if (!pharmacy) {
        throw new Error('Register your pharmacy first. Your pharmacy must be registered before adding medicines.')
      }

      if (!medicineName.trim() || medicinePrice === '' || medicineStock === '') {
        throw new Error('Enter the medicine name, price and stock.')
      }

      const { error } = await supabase
        .from('medicines')
        .insert({
          organization_id: pharmacy.id,
          name: medicineName.trim(),
          description: medicineDescription.trim(),
          price: Number(medicinePrice),
          stock: Number(medicineStock)
        })

      if (error) throw error

      setMedicineName('')
      setMedicineDescription('')
      setMedicinePrice('')
      setMedicineStock('')
      setMessage('Medicine added to your inventory.')
      await loadApplicationData()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function deleteMedicine(id) {
    if (!window.confirm('Delete this medicine listing?')) return

    setBusy(true)
    setError('')
    setMessage('')

    const { error } = await supabase
      .from('medicines')
      .delete()
      .eq('id', id)

    if (error) {
      setError(error.message)
    } else {
      setMessage('Medicine listing deleted.')
      await loadApplicationData()
    }

    setBusy(false)
  }

  async function addDoctor(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    try {
      const hospital = myOrganizations.find(
        item => item.organization_type === 'hospital'
      )

      if (!hospital) {
        throw new Error('Register your hospital first.')
      }

      if (!doctorName.trim() || !doctorSpecialty.trim()) {
        throw new Error('Enter the doctor name and specialty.')
      }

      const { error } = await supabase
        .from('doctors')
        .insert({
          organization_id: hospital.id,
          name: doctorName.trim(),
          specialty: doctorSpecialty.trim(),
          qualifications: doctorQualifications.trim(),
          consultation_fee: doctorFee === '' ? null : Number(doctorFee),
          available: true
        })

      if (error) throw error

      setDoctorName('')
      setDoctorSpecialty('')
      setDoctorQualifications('')
      setDoctorFee('')
      setMessage('Doctor added successfully.')
      await loadApplicationData()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function bookAppointment(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    try {
      if (!appointmentHospital || !appointmentDoctor || !appointmentDate) {
        throw new Error('Select a hospital, doctor and appointment date.')
      }

      const selectedDoctor = doctors.find(
        doctor => doctor.id === appointmentDoctor
      )

      if (!selectedDoctor || selectedDoctor.organization_id !== appointmentHospital) {
        throw new Error('Choose a doctor from the selected hospital.')
      }

      const { error } = await supabase
        .from('appointments')
        .insert({
          customer_id: session.user.id,
          hospital_id: appointmentHospital,
          doctor_id: appointmentDoctor,
          appointment_at: new Date(appointmentDate).toISOString(),
          reason: appointmentReason.trim(),
          status: 'pending'
        })

      if (error) throw error

      setAppointmentHospital('')
      setAppointmentDoctor('')
      setAppointmentDate('')
      setAppointmentReason('')
      setMessage('Appointment request submitted.')
      await loadApplicationData()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function updateAppointmentStatus(id, status) {
    setBusy(true)
    setError('')
    setMessage('')

    const { error } = await supabase
      .from('appointments')
      .update({ status })
      .eq('id', id)

    if (error) {
      setError(
        `Could not update appointment. Your current database policies may not allow this action. ${error.message}`
      )
    } else {
      setMessage(`Appointment ${status}.`)
      await loadApplicationData()
    }

    setBusy(false)
  }

  // IMPROVED NEARBY HOSPITAL SEARCH
  // Tries multiple OpenStreetMap Overpass servers automatically.

  async function findNearbyHospitals() {
    if (!navigator.geolocation) {
      setLocationMessage('Geolocation is not supported by this browser.')
      return
    }

    setLocationLoading(true)
    setLocationMessage('Getting your location...')
    setNearbyHospitals([])

    navigator.geolocation.getCurrentPosition(
      async position => {
        const lat = position.coords.latitude
        const lon = position.coords.longitude

        setLocation({ lat, lon })

        try {
          const databaseHospitals = organizations
            .filter(org =>
              org.organization_type === 'hospital' &&
              org.latitude != null &&
              org.longitude != null
            )
            .map(org => ({
              id: org.id,
              name: org.name,
              address: org.address || '',
              city: org.city || '',
              distance: distanceBetween(
                lat,
                lon,
                Number(org.latitude),
                Number(org.longitude)
              ),
              source: 'Registered hospital',
              mapUrl: `https://www.google.com/maps/dir/?api=1&destination=${org.latitude},${org.longitude}`
            }))
            .filter(hospital =>
              Number.isFinite(hospital.distance) &&
              hospital.distance <= RADIUS_METRES
            )

          let mapHospitals = []
          let searchError = ''

          const endpoints = [
            'https://overpass.kumi.systems/api/interpreter',
            'https://overpass.nchc.org.tw/api/interpreter',
            'https://overpass.private.coffee/api/interpreter',
            'https://overpass-api.de/api/interpreter'
          ]

          const query = `
            [out:json][timeout:25];
            (
              nwr["amenity"="hospital"](around:${RADIUS_METRES},${lat},${lon});
              nwr["healthcare"="hospital"](around:${RADIUS_METRES},${lat},${lon});
            );
            out center tags;
          `

          for (const endpoint of endpoints) {
            const controller = new AbortController()
            const timeout = setTimeout(
              () => controller.abort(),
              25000
            )

            try {
              const response = await fetch(
                `${endpoint}?data=${encodeURIComponent(query)}`,
                {
                  method: 'GET',
                  headers: {
                    Accept: 'application/json'
                  },
                  signal: controller.signal
                }
              )

              if (!response.ok) {
                throw new Error(`Server returned HTTP ${response.status}`)
              }

              const result = await response.json()

              if (!Array.isArray(result.elements)) {
                throw new Error('Invalid hospital data received from server.')
              }

              mapHospitals = result.elements
                .map(item => {
                  const hospitalLat = item.lat ?? item.center?.lat
                  const hospitalLon = item.lon ?? item.center?.lon

                  if (
                    hospitalLat == null ||
                    hospitalLon == null
                  ) {
                    return null
                  }

                  const hospitalDistance = distanceBetween(
                    lat,
                    lon,
                    Number(hospitalLat),
                    Number(hospitalLon)
                  )

                  if (
                    !Number.isFinite(hospitalDistance) ||
                    hospitalDistance > RADIUS_METRES
                  ) {
                    return null
                  }

                  const tags = item.tags || {}

                  return {
                    id: `osm-${item.type}-${item.id}`,
                    name:
                      tags.name ||
                      tags.operator ||
                      'Hospital (name not listed)',
                    address: [
                      tags['addr:street'],
                      tags['addr:suburb'],
                      tags['addr:city']
                    ].filter(Boolean).join(', '),
                    city: tags['addr:city'] || '',
                    distance: hospitalDistance,
                    source: 'OpenStreetMap',
                    mapUrl: `https://www.google.com/maps/dir/?api=1&destination=${hospitalLat},${hospitalLon}`
                  }
                })
                .filter(Boolean)

              searchError = ''
              break
            } catch (err) {
              searchError =
                err.name === 'AbortError'
                  ? 'The hospital server timed out.'
                  : err.message || 'The hospital server could not be reached.'
            } finally {
              clearTimeout(timeout)
            }
          }

          const unique = new Map()

          ;[...databaseHospitals, ...mapHospitals].forEach(hospital => {
            const key = hospital.name.trim().toLowerCase()
            const previous = unique.get(key)

            if (
              !previous ||
              hospital.distance < previous.distance
            ) {
              unique.set(key, hospital)
            }
          })

          const results = [...unique.values()]
            .sort((a, b) => a.distance - b.distance)

          setNearbyHospitals(results)

          if (results.length > 0 && searchError) {
            setLocationMessage(
              `Found ${results.length} registered or mapped hospitals. Some map services were unavailable.`
            )
          } else if (results.length > 0) {
            setLocationMessage(
              `Found ${results.length} hospitals within 20 km. Distances are approximate.`
            )
          } else if (searchError) {
            setLocationMessage(
              `Hospital search could not connect to the map services. ${searchError} Please try again later.`
            )
          } else {
            setLocationMessage(
              'No hospitals were found in OpenStreetMap within 20 km. Try again later.'
            )
          }
        } catch (err) {
          setLocationMessage(
            `Hospital search failed: ${err.message || 'Unexpected error'}. Please try again.`
          )
        } finally {
          setLocationLoading(false)
        }
      },
      err => {
        setLocationLoading(false)

        setLocationMessage(
          err.code === 1
            ? 'Location permission denied. Allow location access and try again.'
            : err.code === 3
              ? 'Getting your location timed out. Please try again.'
              : 'Unable to get your location. Please try again.'
        )
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 60000
      }
    )
  }

  const filteredMedicines = useMemo(() => {
    const search = medicineSearch.trim().toLowerCase()

    return medicines
      .filter(medicine => {
        const name = medicine.name || ''
        const description = medicine.description || ''

        return (
          !search ||
          name.toLowerCase().includes(search) ||
          description.toLowerCase().includes(search)
        )
      })
      .sort((a, b) => Number(a.price) - Number(b.price))
  }, [medicines, medicineSearch])

  const filteredDoctors = useMemo(() => {
    const search = doctorSearch.trim().toLowerCase()

    return doctors.filter(doctor => {
      const hospital = organizations.find(
        org => org.id === doctor.organization_id
      )

      return (
        doctor.available &&
        (!search ||
          (doctor.name || '').toLowerCase().includes(search) ||
          (doctor.specialty || '').toLowerCase().includes(search) ||
          (hospital?.name || '').toLowerCase().includes(search))
      )
    })
  }, [doctors, organizations, doctorSearch])

  const filteredHospitals = useMemo(() => {
    const search = hospitalSearch.trim().toLowerCase()

    return organizations.filter(org =>
      org.organization_type === 'hospital' &&
      (!search ||
        (org.name || '').toLowerCase().includes(search) ||
        (org.city || '').toLowerCase().includes(search) ||
        (org.address || '').toLowerCase().includes(search))
    )
  }, [organizations, hospitalSearch])

  const ownPharmacy = myOrganizations.find(
    org => org.organization_type === 'pharmacy'
  )

  const ownHospital = myOrganizations.find(
    org => org.organization_type === 'hospital'
  )

  const myMedicines = medicines.filter(
    item => item.organization_id === ownPharmacy?.id
  )

  const myDoctors = doctors.filter(
    item => item.organization_id === ownHospital?.id
  )

  const availableAppointmentDoctors = doctors.filter(
    doctor =>
      doctor.organization_id === appointmentHospital &&
      doctor.available
  )

  function organizationForMedicine(medicine) {
    return organizations.find(
      org => org.id === medicine.organization_id
    )
  }

  function organizationForDoctor(doctor) {
    return organizations.find(
      org => org.id === doctor.organization_id
    )
  }

  function organizationForAppointment(appointment) {
    return organizations.find(
      org => org.id === appointment.hospital_id
    )
  }

  function doctorForAppointment(appointment) {
    return doctors.find(
      doctor => doctor.id === appointment.doctor_id
    )
  }

  if (loading) {
    return <div className="auth-page"><div className="auth-card">Loading HealthSync Hub...</div></div>
  }

  if (!session) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="brand-mark">✚</div>
          <h1>HealthSync Hub</h1>
          <p className="subtitle">
            Your healthcare discovery and appointment portal.
          </p>

          <div className="auth-tabs">
            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login')
                setError('')
                setMessage('')
              }}
            >
              Login
            </button>
            <button
              type="button"
              className={mode === 'signup' ? 'active' : ''}
              onClick={() => {
                setMode('signup')
                setError('')
                setMessage('')
              }}
            >
              Sign up
            </button>
          </div>

          <form onSubmit={handleAuth}>
            {mode === 'signup' && (
              <>
                <label>Full name</label>
                <input
                  value={fullName}
                  onChange={event => setFullName(event.target.value)}
                  placeholder="Enter your full name"
                  required
                />

                <label>Account type</label>
                <select
                  value={accountType}
                  onChange={event => setAccountType(event.target.value)}
                >
                  <option value="customer">Customer</option>
                  <option value="pharmacy">Pharmacy</option>
                  <option value="hospital">Hospital</option>
                </select>
              </>
            )}

            <label>Email address</label>
            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="Enter your email"
              required
            />

            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="Enter your password"
              minLength={6}
              required
            />

            <button className="primary-btn" disabled={busy}>
              {busy
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Login'
                  : 'Create account'}
            </button>
          </form>

          {message && <div className="notice">{message}</div>}
          {error && <div className="notice">{error}</div>}

          <p className="small-note">
            HealthSync Hub is a college project prototype. Pharmacy listings
            and appointment requests depend on database records and verification.
          </p>
        </div>
      </div>
    )
  }

  const displayName =
    profile?.full_name ||
    session.user.user_metadata?.full_name ||
    session.user.email

  const account = profile?.account_type ||
    session.user.user_metadata?.account_type ||
    'customer'

  const navigation = [
    'Dashboard',
    'Medicine Finder',
    'Pharmacy Directory',
    'Doctor Finder',
    'Hospital Directory',
    'Nearby Hospitals',
    'Appointments',
    'My Portal'
  ]

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark small">✚</span>
          <span>HealthSync Hub</span>
        </div>

        <div className="user-area">
          <span>{displayName}</span>
          <button
            className="logout-btn"
            onClick={handleLogout}
            disabled={busy}
          >
            Logout
          </button>
        </div>
      </header>

      <div className="welcome">
        <h1>Welcome, {displayName}!</h1>
        <p>
          Your healthcare discovery and appointment portal.
          {' '}Account: {account}
        </p>
      </div>

      <nav className="main-nav">
        {navigation.map(page => (
          <button
            key={page}
            className={activePage === page ? 'selected' : ''}
            onClick={() => {
              setActivePage(page)
              setError('')
              setMessage('')
            }}
          >
            {page}
          </button>
        ))}
      </nav>

      <main>
        {(message || error) && (
          <div className="global-notice">
            {message && <div className="notice">{message}</div>}
            {error && <div className="notice">{error}</div>}
          </div>
        )}

        {activePage === 'Dashboard' && (
          <section>
            <h2>Dashboard</h2>
            <p>Your HealthSync Hub overview.</p>

            <div className="feature-grid">
              <button
                className="feature-card"
                onClick={() => setActivePage('Medicine Finder')}
              >
                <span>💊</span>
                <h3>Medicine Finder</h3>
                <p>Search available medicine listings and compare prices.</p>
              </button>

              <button
                className="feature-card"
                onClick={() => setActivePage('Doctor Finder')}
              >
                <span>🩺</span>
                <h3>Doctor Finder</h3>
                <p>Explore doctors listed by registered hospitals.</p>
              </button>

              <button
                className="feature-card"
                onClick={() => setActivePage('Hospital Directory')}
              >
                <span>🏥</span>
                <h3>Hospital Directory</h3>
                <p>Find verified hospitals in the directory.</p>
              </button>

              <button
                className="feature-card"
                onClick={() => setActivePage('Appointments')}
              >
                <span>📅</span>
                <h3>Appointments</h3>
                <p>Request and view appointment bookings.</p>
              </button>
            </div>

            <div className="result-grid">
              <div className="result-card">
                <h3>Medicine listings</h3>
                <p><strong>{medicines.length}</strong> database listings visible to your account.</p>
              </div>
              <div className="result-card">
                <h3>Verified pharmacies</h3>
                <p><strong>{organizations.filter(o => o.organization_type === 'pharmacy').length}</strong> pharmacies.</p>
              </div>
              <div className="result-card">
                <h3>Verified hospitals</h3>
                <p><strong>{organizations.filter(o => o.organization_type === 'hospital').length}</strong> hospitals.</p>
              </div>
            </div>
          </section>
        )}

        {activePage === 'Medicine Finder' && (
          <section>
            <h2>Medicine Finder</h2>
            <p>Search medicine listings from verified pharmacies. Results depend on the database inventory.</p>

            <input
              className="search-box"
              value={medicineSearch}
              onChange={event => setMedicineSearch(event.target.value)}
              placeholder="Search medicine by name or description..."
            />

            <p className="small-note">
              Results are sorted by listed price, lowest first. Confirm price
              and stock directly with the pharmacy before visiting.
            </p>

            <div className="result-grid">
              {filteredMedicines.map(medicine => {
                const pharmacy = organizationForMedicine(medicine)

                return (
                  <article className="result-card" key={medicine.id}>
                    <h3>{medicine.name}</h3>
                    <p>{medicine.description || 'No description provided.'}</p>
                    <p><strong>Price:</strong> {money(medicine.price)}</p>
                    <p><strong>Stock listed:</strong> {medicine.stock}</p>
                    <p><strong>Pharmacy:</strong> {pharmacy?.name || 'Pharmacy details unavailable'}</p>
                    <p><strong>Location:</strong> {pharmacy?.address || pharmacy?.city || 'Not provided'}</p>
                  </article>
                )
              })}
            </div>

            {filteredMedicines.length === 0 && (
              <div className="empty-state">
                No matching medicine listings found. Try another search or check again later.
              </div>
            )}
          </section>
        )}

        {activePage === 'Pharmacy Directory' && (
          <section>
            <h2>Pharmacy Directory</h2>
            <p>Pharmacies registered and verified in HealthSync Hub.</p>

            <div className="result-grid">
              {organizations
                .filter(org => org.organization_type === 'pharmacy')
                .map(pharmacy => (
                  <article className="result-card" key={pharmacy.id}>
                    <h3>{pharmacy.name}</h3>
                    <span className="verified-label">Verified listing</span>
                    <p>{pharmacy.address || 'Address not provided'}</p>
                    <p>{pharmacy.city || ''}</p>
                    <p>{pharmacy.phone || 'Phone not provided'}</p>
                    <p>
                      <strong>
                        {medicines.filter(m => m.organization_id === pharmacy.id).length}
                      </strong>
                      {' '}medicine listings
                    </p>
                  </article>
                ))}
            </div>

            {organizations.filter(org => org.organization_type === 'pharmacy').length === 0 && (
              <div className="empty-state">
                No verified pharmacies are available yet.
              </div>
            )}
          </section>
        )}

        {activePage === 'Doctor Finder' && (
          <section>
            <h2>Doctor Finder</h2>
            <p>Find doctors listed by verified hospitals.</p>

            <input
              className="search-box"
              value={doctorSearch}
              onChange={event => setDoctorSearch(event.target.value)}
              placeholder="Search doctor, specialty or hospital..."
            />

            <div className="result-grid">
              {filteredDoctors.map(doctor => {
                const hospital = organizationForDoctor(doctor)

                return (
                  <article className="result-card" key={doctor.id}>
                    <h3>Dr. {doctor.name}</h3>
                    <p><strong>Specialty:</strong> {doctor.specialty}</p>
                    <p><strong>Qualifications:</strong> {doctor.qualifications || 'Not provided'}</p>
                    <p><strong>Hospital:</strong> {hospital?.name || 'Hospital details unavailable'}</p>
                    <p><strong>Consultation fee:</strong> {doctor.consultation_fee == null ? 'Not listed' : money(doctor.consultation_fee)}</p>
                    <span className="verified-label">Available listing</span>
                  </article>
                )
              })}
            </div>

            {filteredDoctors.length === 0 && (
              <div className="empty-state">
                No matching available doctors found.
              </div>
            )}
          </section>
        )}

        {activePage === 'Hospital Directory' && (
          <section>
            <h2>Hospital Directory</h2>
            <p>Browse verified hospitals registered on the platform.</p>

            <input
              className="search-box"
              value={hospitalSearch}
              onChange={event => setHospitalSearch(event.target.value)}
              placeholder="Search hospital or city..."
            />

            <div className="result-grid">
              {filteredHospitals.map(hospital => (
                <article className="result-card" key={hospital.id}>
                  <h3>{hospital.name}</h3>
                  <span className="verified-label">Verified listing</span>
                  <p>{hospital.address || 'Address not provided'}</p>
                  <p>{hospital.city || ''}</p>
                  <p>{hospital.phone || 'Phone not provided'}</p>
                  {hospital.address && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hospital.name} ${hospital.address} ${hospital.city || ''}`)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View directions
                    </a>
                  )}
                </article>
              ))}
            </div>

            {filteredHospitals.length === 0 && (
              <div className="empty-state">
                No verified hospitals match your search.
              </div>
            )}
          </section>
        )}

        {activePage === 'Nearby Hospitals' && (
          <section>
            <h2>Nearby Hospitals</h2>
            <p>Find hospitals within 20 km of your current browser location.</p>

            <div className="form-panel">
              <h3>Search using your location</h3>
              <p>Your browser will ask for location permission. Your coordinates are used to calculate approximate distances.</p>
              <button
                className="primary-btn"
                onClick={findNearbyHospitals}
                disabled={locationLoading}
              >
                {locationLoading ? 'Finding hospitals...' : 'Use my location'}
              </button>

              {locationMessage && <p className="small-note">{locationMessage}</p>}
              {location && (
                <p className="small-note">
                  Location acquired: {location.lat.toFixed(5)}, {location.lon.toFixed(5)}
                </p>
              )}
            </div>

            <div className="result-grid">
              {nearbyHospitals.map(hospital => (
                <article className="result-card" key={hospital.id}>
                  <h3>{hospital.name}</h3>
                  <p>{hospital.address || hospital.city || 'Address not available'}</p>
                  <p><strong>Distance:</strong> {(hospital.distance / 1000).toFixed(2)} km</p>
                  <p><strong>Source:</strong> {hospital.source}</p>
                  {hospital.mapUrl && (
                    <a href={hospital.mapUrl} target="_blank" rel="noreferrer">
                      View directions
                    </a>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {activePage === 'Appointments' && (
          <section>
            <h2>Appointments</h2>
            <p>Appointment requests are submitted to the selected hospital.</p>

            {account === 'customer' && (
              <div className="form-panel">
                <h3>Request an appointment</h3>
                <form onSubmit={bookAppointment}>
                  <label>Hospital</label>
                  <select
                    value={appointmentHospital}
                    onChange={event => {
                      setAppointmentHospital(event.target.value)
                      setAppointmentDoctor('')
                    }}
                    required
                  >
                    <option value="">Select a hospital</option>
                    {organizations
                      .filter(org => org.organization_type === 'hospital')
                      .map(hospital => (
                        <option key={hospital.id} value={hospital.id}>
                          {hospital.name}
                        </option>
                      ))}
                  </select>

                  <label>Doctor</label>
                  <select
                    value={appointmentDoctor}
                    onChange={event => setAppointmentDoctor(event.target.value)}
                    required
                    disabled={!appointmentHospital}
                  >
                    <option value="">Select a doctor</option>
                    {availableAppointmentDoctors.map(doctor => (
                      <option key={doctor.id} value={doctor.id}>
                        {doctor.name} — {doctor.specialty}
                      </option>
                    ))}
                  </select>

                  <label>Date and time</label>
                  <input
                    type="datetime-local"
                    value={appointmentDate}
                    onChange={event => setAppointmentDate(event.target.value)}
                    min={new Date().toISOString().slice(0, 16)}
                    required
                  />

                  <label>Reason for appointment</label>
                  <textarea
                    value={appointmentReason}
                    onChange={event => setAppointmentReason(event.target.value)}
                    placeholder="Briefly describe the reason for your appointment"
                  />

                  <button className="primary-btn" disabled={busy}>
                    {busy ? 'Submitting...' : 'Request appointment'}
                  </button>
                </form>
              </div>
            )}

            <h3>Appointment records</h3>
            <div className="result-grid">
              {appointments.map(appointment => {
                const hospital = organizationForAppointment(appointment)
                const doctor = doctorForAppointment(appointment)

                return (
                  <article className="result-card" key={appointment.id}>
                    <h3>{hospital?.name || 'Hospital appointment'}</h3>
                    <p><strong>Doctor:</strong> {doctor?.name || 'Doctor details unavailable'}</p>
                    <p><strong>Date:</strong> {new Date(appointment.appointment_at).toLocaleString()}</p>
                    <p><strong>Reason:</strong> {appointment.reason || 'Not specified'}</p>
                    <p><strong>Status:</strong> <span className="status-label">{appointment.status}</span></p>

                    {account === 'hospital' &&
                      myOrganizations.some(org => org.id === appointment.hospital_id) &&
                      appointment.status === 'pending' && (
                        <div>
                          <button
                            className="primary-btn"
                            disabled={busy}
                            onClick={() => updateAppointmentStatus(appointment.id, 'accepted')}
                          >
                            Accept
                          </button>
                          <button
                            className="logout-btn"
                            disabled={busy}
                            onClick={() => updateAppointmentStatus(appointment.id, 'rejected')}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                  </article>
                )
              })}
            </div>

            {appointments.length === 0 && (
              <div className="empty-state">
                No appointment records are available to this account.
              </div>
            )}
          </section>
        )}

        {activePage === 'My Portal' && (
          <section>
            <h2>My Portal</h2>
            <p>Manage your organization, inventory or doctor listings.</p>

            <div className="info-panel">
              <h3>Account details</h3>
              <p><strong>Name:</strong> {displayName}</p>
              <p><strong>Email:</strong> {session.user.email}</p>
              <p><strong>Account type:</strong> {account}</p>
            </div>

            {account !== 'customer' && (
              <div className="form-panel">
                <h3>Register your {account}</h3>
                <p>Your organization will remain unverified until an authorized administrator verifies it.</p>

                <form onSubmit={registerOrganization}>
                  <label>Organization name</label>
                  <input
                    value={organizationName}
                    onChange={event => setOrganizationName(event.target.value)}
                    placeholder="Enter organization name"
                    required
                  />

                  <label>Address</label>
                  <textarea
                    value={organizationAddress}
                    onChange={event => setOrganizationAddress(event.target.value)}
                    placeholder="Enter full address"
                    required
                  />

                  <label>City</label>
                  <input
                    value={organizationCity}
                    onChange={event => setOrganizationCity(event.target.value)}
                    placeholder="Bengaluru"
                    required
                  />

                  <label>Phone</label>
                  <input
                    value={organizationPhone}
                    onChange={event => setOrganizationPhone(event.target.value)}
                    placeholder="Contact number"
                  />

                  <button className="primary-btn" disabled={busy}>
                    Submit organization
                  </button>
                </form>
              </div>
            )}

            {account === 'pharmacy' && (
              <>
                <div className="form-panel">
                  <h3>Add medicine to inventory</h3>

                  {!ownPharmacy && (
                    <p className="small-note">
                      Register your pharmacy above first. You can add inventory after registration.
                    </p>
                  )}

                  <form onSubmit={addMedicine}>
                    <label>Medicine name</label>
                    <input
                      value={medicineName}
                      onChange={event => setMedicineName(event.target.value)}
                      placeholder="Medicine name"
                      required
                    />

                    <label>Description</label>
                    <textarea
                      value={medicineDescription}
                      onChange={event => setMedicineDescription(event.target.value)}
                      placeholder="Optional description"
                    />

                    <label>Price (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={medicinePrice}
                      onChange={event => setMedicinePrice(event.target.value)}
                      required
                    />

                    <label>Stock quantity</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={medicineStock}
                      onChange={event => setMedicineStock(event.target.value)}
                      required
                    />

                    <button
                      className="primary-btn"
                      disabled={busy || !ownPharmacy}
                    >
                      Add medicine
                    </button>
                  </form>
                </div>

                <h3>Your medicine listings</h3>
                <div className="result-grid">
                  {myMedicines.map(medicine => (
                    <article className="result-card" key={medicine.id}>
                      <h3>{medicine.name}</h3>
                      <p>Price: {money(medicine.price)}</p>
                      <p>Stock: {medicine.stock}</p>
                      <button
                        className="logout-btn"
                        disabled={busy}
                        onClick={() => deleteMedicine(medicine.id)}
                      >
                        Delete listing
                      </button>
                    </article>
                  ))}
                </div>

                {ownPharmacy && myMedicines.length === 0 && (
                  <div className="empty-state">
                    Your pharmacy has no medicine listings yet.
                  </div>
                )}
              </>
            )}

            {account === 'hospital' && (
              <>
                <div className="form-panel">
                  <h3>Add doctor</h3>

                  {!ownHospital && (
                    <p className="small-note">
                      Register your hospital above first.
                    </p>
                  )}

                  <form onSubmit={addDoctor}>
                    <label>Doctor name</label>
                    <input
                      value={doctorName}
                      onChange={event => setDoctorName(event.target.value)}
                      placeholder="Doctor name"
                      required
                    />

                    <label>Specialty</label>
                    <input
                      value={doctorSpecialty}
                      onChange={event => setDoctorSpecialty(event.target.value)}
                      placeholder="Example: General Medicine"
                      required
                    />

                    <label>Qualifications</label>
                    <input
                      value={doctorQualifications}
                      onChange={event => setDoctorQualifications(event.target.value)}
                      placeholder="Qualifications"
                    />

                    <label>Consultation fee (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={doctorFee}
                      onChange={event => setDoctorFee(event.target.value)}
                      placeholder="Optional"
                    />

                    <button
                      className="primary-btn"
                      disabled={busy || !ownHospital}
                    >
                      Add doctor
                    </button>
                  </form>
                </div>

                <h3>Your doctor listings</h3>
                <div className="result-grid">
                  {myDoctors.map(doctor => (
                    <article className="result-card" key={doctor.id}>
                      <h3>{doctor.name}</h3>
                      <p>Specialty: {doctor.specialty}</p>
                      <p>Qualifications: {doctor.qualifications || 'Not provided'}</p>
                      <p>Fee: {doctor.consultation_fee == null ? 'Not listed' : money(doctor.consultation_fee)}</p>
                    </article>
                  ))}
                </div>
              </>
            )}

            <div className="info-panel">
              <h3>Your registered organizations</h3>

              {myOrganizations.map(org => (
                <div key={org.id}>
                  <p><strong>{org.name}</strong> — {org.organization_type}</p>
                  <p>{org.address}, {org.city}</p>
                  <p>
                    Status: {org.verified
                      ? 'Verified'
                      : 'Awaiting administrator verification'}
                  </p>
                </div>
              ))}

              {myOrganizations.length === 0 && (
                <p>No organization has been registered to this account yet.</p>
              )}
            </div>
          </section>
        )}
      </main>

      <footer className="footer">
        HealthSync Hub · College Project Prototype · Information and availability should be confirmed with the provider.
      </footer>
    </div>
  )
}

export default App
