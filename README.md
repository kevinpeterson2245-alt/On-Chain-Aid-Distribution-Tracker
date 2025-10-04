# 📚 On-Chain Aid Distribution Tracker

Welcome to a transparent solution for verifying the distribution of educational technology through aid programs! This project uses the Stacks blockchain and Clarity smart contracts to ensure that donated tech (like laptops, tablets, and e-learning devices) reaches intended recipients, such as schools and students in underserved areas. By leveraging blockchain's immutability, it combats corruption, misallocation, and lack of accountability in aid supply chains.

## ✨ Features

🔍 Real-time tracking of tech items from donor to recipient  
✅ On-chain verification of delivery with digital signatures  
📊 Immutable audit logs for donors, NGOs, and auditors  
🚫 Fraud prevention through unique item identifiers and duplicate checks  
💰 Optional fund management for aid donations (convertible to tech purchases)  
👥 Role-based access for donors, distributors, recipients, and verifiers  
📈 Reporting tools for impact assessment and compliance  

## 🛠 How It Works

This system involves 8 smart contracts written in Clarity to handle different aspects of the aid distribution lifecycle. It ensures end-to-end transparency while solving real-world issues like aid diversion in humanitarian efforts.

**For Donors**  
- Register via DonorRegistry and contribute funds or items through FundManager/ItemNFT.  
- Monitor distributions in real-time using DistributionTracker and AuditLog.  

**For Distributors (e.g., NGOs)**  
- Use DistributionTracker to assign minted NFTs to registered recipients.  
- Submit off-chain proofs to VerificationOracle for on-chain stamping.  

**For Recipients**  
- Register in RecipientRegistry with proof of need.  
- Claim items via ClaimManager and provide verification (e.g., photo/signature hash).  

**For Verifiers/Auditors**  
- Query AuditLog for full transaction history.  
- Use VerificationOracle to confirm ownership and delivery status instantly.  

That's it! Your aid efforts are now verifiable, transparent, and fraud-resistant on the blockchain.