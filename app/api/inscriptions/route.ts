import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import nodemailer from 'nodemailer'
import { emailAdminNouvelleInscription } from '@/lib/emails'
import { DATES } from '@/lib/dates'
import crypto from 'crypto'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

async function sendEmail(to: string, subject: string, html: string) {
  await transporter.sendMail({
    from: '"CJD Rouen — Dîner confidentiel" <baptiste@kontfeel.fr>',
    to,
    subject,
    html,
  })
}

export async function POST(req: NextRequest) {
  const { prenom, nom, email, tel, dateId, dateIds, test } = await req.json()
  const isTest = test === true

  // Plusieurs dîners possibles en une fois ; `dateId` seul reste accepté.
  const ids: string[] = Array.isArray(dateIds) ? (dateIds as string[]).filter((id, i, a) => a.indexOf(id) === i) : dateId ? [dateId] : []

  if (!prenom || !nom || !email || !tel || ids.length === 0)
    return NextResponse.json({ error: 'Champs manquants' }, { status: 400 })

  const dates = ids.map(id => DATES.find(d => d.id === id))
  if (dates.some(d => !d)) return NextResponse.json({ error: 'Date invalide' }, { status: 400 })
  if (dates.some(d => d!.grise)) return NextResponse.json({ error: 'Date indisponible' }, { status: 409 })

  // Pas de limite d'inscriptions par personne. On évite seulement les doublons :
  // une personne déjà inscrite à un dîner n'y est pas réinscrite. En mode test,
  // aucun contrôle (pour pouvoir tester autant de fois qu'on veut).
  let aInscrire = dates.map(d => d!)
  if (!isTest) {
    const { data: existing } = await supabaseAdmin
      .from('inscriptions')
      .select('date_id')
      .eq('email', email)
      .in('date_id', ids)
      .eq('annule', false)
      .eq('is_test', false)

    const deja = new Set((existing ?? []).map(r => r.date_id))
    aInscrire = aInscrire.filter(d => !deja.has(d.id))
    if (aInscrire.length === 0)
      return NextResponse.json({ error: 'Déjà inscrit' }, { status: 409 })
  }

  const rows: Record<string, any>[] = aInscrire.map(d => ({
    prenom, nom, email, tel,
    date_id: d.id,
    date_label: d.label,
    cancel_token: crypto.randomUUID(),
    annule: false,
    is_test: isTest,
  }))

  let { error } = await supabaseAdmin.from('inscriptions').insert(rows)

  // Tolère l'absence de la colonne is_test (migration pas encore appliquée).
  if (error && /is_test/.test(error.message)) {
    rows.forEach(r => delete r.is_test)
    if (isTest) return NextResponse.json({ error: 'Colonne is_test manquante — appliquer la migration Supabase.' }, { status: 500 })
    ;({ error } = await supabaseAdmin.from('inscriptions').insert(rows))
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const totaux = await Promise.all(aInscrire.map(async d => {
    const { count } = await supabaseAdmin
      .from('inscriptions')
      .select('*', { count: 'exact', head: true })
      .eq('date_id', d.id)
      .eq('annule', false)
      .eq('is_test', false)
    return { label: d.label, totalInscrits: count ?? 1 }
  }))

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL!
  const tag = isTest ? '[TEST] ' : ''

  // Notification à l'admin (une seule, même si plusieurs dîners sont choisis).
  try {
    const admin = emailAdminNouvelleInscription({
      prenom, nom, email, tel,
      dates: totaux,
      adminUrl: `${baseUrl}/admin`,
    })
    await sendEmail(process.env.ADMIN_EMAIL!, tag + admin.subject, admin.html)
  } catch (e: any) {
    console.error('Erreur email admin:', e.message)
  }

  return NextResponse.json({ ok: true, test: isTest })
}
