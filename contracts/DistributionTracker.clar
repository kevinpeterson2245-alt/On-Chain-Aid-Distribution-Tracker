(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-ITEM-ID u101)
(define-constant ERR-INVALID-RECIPIENT u102)
(define-constant ERR-INVALID-DISTRIBUTOR u103)
(define-constant ERR-INVALID-STATUS u104)
(define-constant ERR-INVALID-TIMESTAMP u105)
(define-constant ERR-ITEM-ALREADY-ASSIGNED u106)
(define-constant ERR-ITEM-NOT-FOUND u107)
(define-constant ERR-RECIPIENT-NOT-REGISTERED u108)
(define-constant ERR-DISTRIBUTION-NOT-FOUND u109)
(define-constant ERR-INVALID-PROOF-HASH u110)
(define-constant ERR-STATUS-UPDATE-NOT-ALLOWED u111)
(define-constant ERR-INVALID-QUANTITY u112)
(define-constant ERR-INVALID-LOCATION u113)
(define-constant ERR-INVALID-DESCRIPTION u114)
(define-constant ERR-MAX-DISTRIBUTIONS-EXCEEDED u115)
(define-constant ERR-INVALID-AUDIT-LOG u116)
(define-constant ERR-INVALID-CLAIM u117)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u118)
(define-constant ERR-INVALID-UPDATE-PARAM u119)
(define-constant ERR-INVALID-VERIFICATION u120)

(define-data-var next-distribution-id uint u0)
(define-data-var max-distributions uint u10000)
(define-data-var authority-contract (optional principal) none)
(define-data-var item-nft-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var recipient-registry-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var verification-oracle-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var audit-log-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var claim-manager-contract principal 'SP000000000000000000002Q6VF78)

(define-map distributions
  uint
  {
    item-id: uint,
    recipient: principal,
    distributor: principal,
    timestamp: uint,
    status: (string-ascii 20),
    proof-hash: (buff 32),
    quantity: uint,
    location: (string-utf8 100),
    description: (string-utf8 256)
  }
)

(define-map distributions-by-item
  uint
  uint
)

(define-map distribution-updates
  uint
  {
    update-status: (string-ascii 20),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-distribution (id uint))
  (map-get? distributions id)
)

(define-read-only (get-distribution-by-item (item-id uint))
  (let ((dist-id (map-get? distributions-by-item item-id)))
    (match dist-id d-id (get-distribution d-id) none)
  )
)

(define-read-only (get-distribution-updates (id uint))
  (map-get? distribution-updates id)
)

(define-read-only (is-item-assigned (item-id uint))
  (is-some (map-get? distributions-by-item item-id))
)

(define-private (validate-item-id (item-id uint))
  (if (> item-id u0)
      (ok true)
      (err ERR-INVALID-ITEM-ID))
)

(define-private (validate-recipient (recipient principal))
  (if (not (is-eq recipient 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-INVALID-RECIPIENT))
)

(define-private (validate-distributor (distributor principal))
  (if (not (is-eq distributor 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-INVALID-DISTRIBUTOR))
)

(define-private (validate-status (status (string-ascii 20)))
  (if (or (is-eq status "assigned") (is-eq status "delivered") (is-eq status "claimed") (is-eq status "disputed"))
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-proof-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
      (ok true)
      (err ERR-INVALID-PROOF-HASH))
)

(define-private (validate-quantity (qty uint))
  (if (> qty u0)
      (ok true)
      (err ERR-INVALID-QUANTITY))
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-description (desc (string-utf8 256)))
  (if (<= (len desc) u256)
      (ok true)
      (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-distributions (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-distributions new-max)
    (ok true)
  )
)

(define-public (assign-item
  (item-id uint)
  (recipient principal)
  (quantity uint)
  (location (string-utf8 100))
  (description (string-utf8 256))
)
  (let (
        (next-id (var-get next-distribution-id))
        (current-max (var-get max-distributions))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-DISTRIBUTIONS-EXCEEDED))
    (try! (validate-item-id item-id))
    (try! (validate-recipient recipient))
    (try! (validate-quantity quantity))
    (try! (validate-location location))
    (try! (validate-description description))
    (asserts! (not (is-item-assigned item-id)) (err ERR-ITEM-ALREADY-ASSIGNED))
    (asserts! (is-ok (contract-call? .recipient-registry-contract is-registered recipient)) (err ERR-RECIPIENT-NOT-REGISTERED))
    (try! (contract-call? .item-nft-contract transfer item-id tx-sender recipient))
    (map-set distributions next-id
      {
        item-id: item-id,
        recipient: recipient,
        distributor: tx-sender,
        timestamp: block-height,
        status: "assigned",
        proof-hash: 0x,
        quantity: quantity,
        location: location,
        description: description
      }
    )
    (map-set distributions-by-item item-id next-id)
    (try! (contract-call? .audit-log-contract log-event next-id "assigned" block-height tx-sender))
    (var-set next-distribution-id (+ next-id u1))
    (print { event: "item-assigned", id: next-id, item-id: item-id })
    (ok next-id)
  )
)

(define-public (confirm-delivery
  (dist-id uint)
  (proof-hash (buff 32))
)
  (let ((dist (map-get? distributions dist-id)))
    (match dist
      d
        (begin
          (asserts! (is-eq (get distributor d) tx-sender) (err ERR-NOT-AUTHORIZED))
          (asserts! (is-eq (get status d) "assigned") (err ERR-STATUS-UPDATE-NOT-ALLOWED))
          (try! (validate-proof-hash proof-hash))
          (try! (contract-call? .verification-oracle-contract verify-proof dist-id proof-hash))
          (map-set distributions dist-id
            (merge d { status: "delivered", proof-hash: proof-hash, timestamp: block-height })
          )
          (map-set distribution-updates dist-id
            {
              update-status: "delivered",
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (try! (contract-call? .audit-log-contract log-event dist-id "delivered" block-height tx-sender))
          (print { event: "delivery-confirmed", id: dist-id })
          (ok true)
        )
      (err ERR-DISTRIBUTION-NOT-FOUND)
    )
  )
)

(define-public (claim-item
  (dist-id uint)
)
  (let ((dist (map-get? distributions dist-id)))
    (match dist
      d
        (begin
          (asserts! (is-eq (get recipient d) tx-sender) (err ERR-NOT-AUTHORIZED))
          (asserts! (is-eq (get status d) "delivered") (err ERR-STATUS-UPDATE-NOT-ALLOWED))
          (map-set distributions dist-id
            (merge d { status: "claimed", timestamp: block-height })
          )
          (map-set distribution-updates dist-id
            {
              update-status: "claimed",
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (try! (contract-call? .audit-log-contract log-event dist-id "claimed" block-height tx-sender))
          (try! (contract-call? .claim-manager-contract register-claim dist-id tx-sender))
          (print { event: "item-claimed", id: dist-id })
          (ok true)
        )
      (err ERR-DISTRIBUTION-NOT-FOUND)
    )
  )
)

(define-public (dispute-distribution
  (dist-id uint)
  (reason (string-utf8 256))
)
  (let ((dist (map-get? distributions dist-id)))
    (match dist
      d
        (begin
          (asserts! (or (is-eq (get recipient d) tx-sender) (is-eq (get distributor d) tx-sender)) (err ERR-NOT-AUTHORIZED))
          (asserts! (not (is-eq (get status d) "disputed")) (err ERR-STATUS-UPDATE-NOT-ALLOWED))
          (try! (validate-description reason))
          (map-set distributions dist-id
            (merge d { status: "disputed", timestamp: block-height })
          )
          (map-set distribution-updates dist-id
            {
              update-status: "disputed",
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (try! (contract-call? .audit-log-contract log-event dist-id "disputed" block-height tx-sender))
          (print { event: "distribution-disputed", id: dist-id, reason: reason })
          (ok true)
        )
      (err ERR-DISTRIBUTION-NOT-FOUND)
    )
  )
)

(define-public (get-distribution-count)
  (ok (var-get next-distribution-id))
)