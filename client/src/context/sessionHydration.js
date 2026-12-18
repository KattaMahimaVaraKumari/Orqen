export function createSessionHydrator({
  getCurrentUser,
  onStart,
  onSuccess,
  onFailure,
}) {
  let revision = 0
  let inFlight = null

  return {
    invalidate() {
      revision += 1
      inFlight = null
      return revision
    },
    hydrate() {
      if (inFlight) return inFlight

      const requestRevision = revision
      onStart()
      const request = Promise.resolve().then(getCurrentUser)
      const hydration = request
        .then((user) => {
          if (requestRevision === revision) onSuccess(user)
          return { status: 'success', user }
        })
        .catch((error) => {
          if (requestRevision === revision) onFailure(error)
          return { status: 'failure', error }
        })
        .finally(() => {
          if (inFlight === hydration) inFlight = null
        })

      inFlight = hydration
      return hydration
    },
  }
}
