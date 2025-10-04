import { describe, it, expect, beforeEach } from "vitest";
import { ClarityValue, uintCV, principalCV, asciiCV, buffCV, tupleCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_ITEM_ID = 101;
const ERR_INVALID_RECIPIENT = 102;
const ERR_INVALID_DISTRIBUTOR = 103;
const ERR_INVALID_STATUS = 104;
const ERR_INVALID_TIMESTAMP = 105;
const ERR_ITEM_ALREADY_ASSIGNED = 106;
const ERR_ITEM_NOT_FOUND = 107;
const ERR_RECIPIENT_NOT_REGISTERED = 108;
const ERR_DISTRIBUTION_NOT_FOUND = 109;
const ERR_INVALID_PROOF_HASH = 110;
const ERR_STATUS_UPDATE_NOT_ALLOWED = 111;
const ERR_INVALID_QUANTITY = 112;
const ERR_INVALID_LOCATION = 113;
const ERR_INVALID_DESCRIPTION = 114;
const ERR_MAX_DISTRIBUTIONS_EXCEEDED = 115;
const ERR_INVALID_UPDATE_PARAM = 119;
const ERR_AUTHORITY_NOT_VERIFIED = 118;

interface Distribution {
  itemId: number;
  recipient: string;
  distributor: string;
  timestamp: number;
  status: string;
  proofHash: Buffer;
  quantity: number;
  location: string;
  description: string;
}

interface DistributionUpdate {
  updateStatus: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class DistributionTrackerMock {
  state: {
    nextDistributionId: number;
    maxDistributions: number;
    authorityContract: string | null;
    distributions: Map<number, Distribution>;
    distributionsByItem: Map<number, number>;
    distributionUpdates: Map<number, DistributionUpdate>;
  } = {
    nextDistributionId: 0,
    maxDistributions: 10000,
    authorityContract: null,
    distributions: new Map(),
    distributionsByItem: new Map(),
    distributionUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  registeredRecipients: Set<string> = new Set(["ST2RECIP"]);
  contractCalls: Array<{ contract: string; method: string; args: any[] }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextDistributionId: 0,
      maxDistributions: 10000,
      authorityContract: null,
      distributions: new Map(),
      distributionsByItem: new Map(),
      distributionUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.registeredRecipients = new Set(["ST2RECIP"]);
    this.contractCalls = [];
  }

  mockContractCall(contract: string, method: string, args: any[]): Result<any> {
    this.contractCalls.push({ contract, method, args });
    if (contract === ".recipient-registry-contract" && method === "is-registered") {
      return { ok: true, value: this.registeredRecipients.has(args[0]) };
    }
    if (contract === ".item-nft-contract" && method === "transfer") {
      return { ok: true, value: true };
    }
    if (contract === ".verification-oracle-contract" && method === "verify-proof") {
      return { ok: true, value: true };
    }
    if (contract === ".audit-log-contract" && method === "log-event") {
      return { ok: true, value: true };
    }
    if (contract === ".claim-manager-contract" && method === "register-claim") {
      return { ok: true, value: true };
    }
    return { ok: false, value: false };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxDistributions(newMax: number): Result<boolean> {
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.maxDistributions = newMax;
    return { ok: true, value: true };
  }

  assignItem(
    itemId: number,
    recipient: string,
    quantity: number,
    location: string,
    description: string
  ): Result<number> {
    if (this.state.nextDistributionId >= this.state.maxDistributions) return { ok: false, value: ERR_MAX_DISTRIBUTIONS_EXCEEDED };
    if (itemId <= 0) return { ok: false, value: ERR_INVALID_ITEM_ID };
    if (recipient === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (quantity <= 0) return { ok: false, value: ERR_INVALID_QUANTITY };
    if (!location || location.length > 100) return { ok: false, value: ERR_INVALID_LOCATION };
    if (description.length > 256) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (this.state.distributionsByItem.has(itemId)) return { ok: false, value: ERR_ITEM_ALREADY_ASSIGNED };
    if (!this.registeredRecipients.has(recipient)) return { ok: false, value: ERR_RECIPIENT_NOT_REGISTERED };

    this.mockContractCall(".item-nft-contract", "transfer", [itemId, this.caller, recipient]);
    const id = this.state.nextDistributionId;
    const dist: Distribution = {
      itemId,
      recipient,
      distributor: this.caller,
      timestamp: this.blockHeight,
      status: "assigned",
      proofHash: Buffer.alloc(32),
      quantity,
      location,
      description,
    };
    this.state.distributions.set(id, dist);
    this.state.distributionsByItem.set(itemId, id);
    this.mockContractCall(".audit-log-contract", "log-event", [id, "assigned", this.blockHeight, this.caller]);
    this.state.nextDistributionId++;
    return { ok: true, value: id };
  }

  confirmDelivery(distId: number, proofHash: Buffer): Result<boolean> {
    const dist = this.state.distributions.get(distId);
    if (!dist) return { ok: false, value: ERR_DISTRIBUTION_NOT_FOUND };
    if (dist.distributor !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (dist.status !== "assigned") return { ok: false, value: ERR_STATUS_UPDATE_NOT_ALLOWED };
    if (proofHash.length !== 32) return { ok: false, value: ERR_INVALID_PROOF_HASH };
    this.mockContractCall(".verification-oracle-contract", "verify-proof", [distId, proofHash]);
    const updated: Distribution = { ...dist, status: "delivered", proofHash, timestamp: this.blockHeight };
    this.state.distributions.set(distId, updated);
    this.state.distributionUpdates.set(distId, {
      updateStatus: "delivered",
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    this.mockContractCall(".audit-log-contract", "log-event", [distId, "delivered", this.blockHeight, this.caller]);
    return { ok: true, value: true };
  }

  claimItem(distId: number): Result<boolean> {
    const dist = this.state.distributions.get(distId);
    if (!dist) return { ok: false, value: ERR_DISTRIBUTION_NOT_FOUND };
    if (dist.recipient !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (dist.status !== "delivered") return { ok: false, value: ERR_STATUS_UPDATE_NOT_ALLOWED };
    const updated: Distribution = { ...dist, status: "claimed", timestamp: this.blockHeight };
    this.state.distributions.set(distId, updated);
    this.state.distributionUpdates.set(distId, {
      updateStatus: "claimed",
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    this.mockContractCall(".audit-log-contract", "log-event", [distId, "claimed", this.blockHeight, this.caller]);
    this.mockContractCall(".claim-manager-contract", "register-claim", [distId, this.caller]);
    return { ok: true, value: true };
  }

  disputeDistribution(distId: number, reason: string): Result<boolean> {
    const dist = this.state.distributions.get(distId);
    if (!dist) return { ok: false, value: ERR_DISTRIBUTION_NOT_FOUND };
    if (dist.recipient !== this.caller && dist.distributor !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (dist.status === "disputed") return { ok: false, value: ERR_STATUS_UPDATE_NOT_ALLOWED };
    if (reason.length > 256) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    const updated: Distribution = { ...dist, status: "disputed", timestamp: this.blockHeight };
    this.state.distributions.set(distId, updated);
    this.state.distributionUpdates.set(distId, {
      updateStatus: "disputed",
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    this.mockContractCall(".audit-log-contract", "log-event", [distId, "disputed", this.blockHeight, this.caller]);
    return { ok: true, value: true };
  }

  getDistribution(id: number): Distribution | null {
    return this.state.distributions.get(id) || null;
  }

  getDistributionByItem(itemId: number): Distribution | null {
    const distId = this.state.distributionsByItem.get(itemId);
    return distId !== undefined ? this.getDistribution(distId) : null;
  }

  getDistributionCount(): Result<number> {
    return { ok: true, value: this.state.nextDistributionId };
  }
}

describe("DistributionTracker", () => {
  let contract: DistributionTrackerMock;

  beforeEach(() => {
    contract = new DistributionTrackerMock();
    contract.reset();
  });

  it("assigns an item successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop for education");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const dist = contract.getDistribution(0);
    expect(dist?.itemId).toBe(1);
    expect(dist?.recipient).toBe("ST2RECIP");
    expect(dist?.distributor).toBe("ST1TEST");
    expect(dist?.status).toBe("assigned");
    expect(dist?.quantity).toBe(1);
    expect(dist?.location).toBe("SchoolA");
    expect(dist?.description).toBe("Laptop for education");
  });

  it("rejects assignment for unregistered recipient", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.assignItem(1, "ST3UNREG", 1, "SchoolA", "Laptop");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_RECIPIENT_NOT_REGISTERED);
  });

  it("rejects duplicate item assignment", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const result = contract.assignItem(1, "ST2RECIP", 1, "SchoolB", "Tablet");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ITEM_ALREADY_ASSIGNED);
  });

  it("confirms delivery successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const proof = Buffer.alloc(32, 1);
    const result = contract.confirmDelivery(0, proof);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const dist = contract.getDistribution(0);
    expect(dist?.status).toBe("delivered");
    expect(dist?.proofHash).toEqual(proof);
  });

  it("rejects delivery confirmation by non-distributor", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    contract.caller = "ST3FAKE";
    const proof = Buffer.alloc(32, 1);
    const result = contract.confirmDelivery(0, proof);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("claims item successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const proof = Buffer.alloc(32, 1);
    contract.confirmDelivery(0, proof);
    contract.caller = "ST2RECIP";
    const result = contract.claimItem(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const dist = contract.getDistribution(0);
    expect(dist?.status).toBe("claimed");
  });

  it("rejects claim by non-recipient", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const proof = Buffer.alloc(32, 1);
    contract.confirmDelivery(0, proof);
    contract.caller = "ST3FAKE";
    const result = contract.claimItem(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("disputes distribution successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const proof = Buffer.alloc(32, 1);
    contract.confirmDelivery(0, proof);
    contract.caller = "ST2RECIP";
    const result = contract.disputeDistribution(0, "Item not received");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const dist = contract.getDistribution(0);
    expect(dist?.status).toBe("disputed");
  });

  it("rejects dispute by unauthorized user", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const proof = Buffer.alloc(32, 1);
    contract.confirmDelivery(0, proof);
    contract.caller = "ST3FAKE";
    const result = contract.disputeDistribution(0, "Invalid");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets max distributions successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setMaxDistributions(20000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxDistributions).toBe(20000);
  });

  it("rejects max distributions change without authority", () => {
    const result = contract.setMaxDistributions(20000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("returns correct distribution count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    contract.assignItem(2, "ST2RECIP", 2, "SchoolB", "Tablets");
    const result = contract.getDistributionCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("gets distribution by item successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const dist = contract.getDistributionByItem(1);
    expect(dist?.itemId).toBe(1);
    expect(dist?.recipient).toBe("ST2RECIP");
  });

  it("rejects assignment with invalid item id", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.assignItem(0, "ST2RECIP", 1, "SchoolA", "Laptop");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ITEM_ID);
  });

  it("rejects assignment with max distributions exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxDistributions = 1;
    contract.assignItem(1, "ST2RECIP", 1, "SchoolA", "Laptop");
    const result = contract.assignItem(2, "ST2RECIP", 1, "SchoolB", "Tablet");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_DISTRIBUTIONS_EXCEEDED);
  });
});