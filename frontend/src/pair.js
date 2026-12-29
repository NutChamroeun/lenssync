export function pairingTicket(input, origin) {
  const prefix = origin + '/camera#'
  if (!input.startsWith(prefix)) return null
  const token = input.slice(prefix.length)
  return /^[\w-]{43}$/.test(token) ? token : null
}
