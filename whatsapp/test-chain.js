/**
 * Quick test: verify on-chain state for SwarajID contract
 */
require('dotenv').config();
const { ethers } = require('ethers');

const RPC = process.env.ETH_RPC_URL;
const KEY = process.env.RELAYER_PRIVATE_KEY;
const CONTRACT = process.env.SWARAJID_CONTRACT || '0xaf606abd76f9581c02762ba0cb2851215abd328c';

const ABI = [
  "function owner() view returns (address)",
  "function managers(address) view returns (bool)",
  "function getWorkerProfile(address) view returns (tuple(bool isRegistered, uint256 swarajScore, uint256 jobsCompleted, uint256 grievanceCount, uint256 lastUpdated, string segment))",
  "function registerWorker(address, string) external",
  "function addManager(address) external"
];

async function main() {
  console.log('--- SwarajID On-Chain Test ---\n');
  console.log('RPC:', RPC);
  console.log('Contract:', CONTRACT);

  const provider = new ethers.JsonRpcProvider(RPC);
  const wallet = new ethers.Wallet(KEY, provider);
  const contract = new ethers.Contract(CONTRACT, ABI, wallet);

  // 1. Check relayer balance
  const balance = await provider.getBalance(wallet.address);
  console.log(`\nRelayer: ${wallet.address}`);
  console.log(`Balance: ${ethers.formatEther(balance)} ETH`);

  if (balance === 0n) {
    console.log('\n❌ PROBLEM: Relayer wallet has 0 ETH! Transactions cannot be sent.');
    console.log('   Get Sepolia ETH from: https://sepoliafaucet.com or https://faucets.chain.link');
    return;
  }

  // 2. Check contract owner
  try {
    const owner = await contract.owner();
    console.log(`\nContract Owner: ${owner}`);
    
    // 3. Check if relayer is manager
    const isManager = await contract.managers(wallet.address);
    console.log(`Relayer is Manager: ${isManager}`);
    
    if (!isManager && owner.toLowerCase() !== wallet.address.toLowerCase()) {
      console.log('\n⚠️  PROBLEM: Relayer is NOT the owner and NOT a manager.');
      console.log('   The relayer needs to be added as a manager, or it must be the contract owner.');
      console.log('   If you deployed with a different wallet, you need to call addManager() from that wallet.');
      
      // Try adding relayer as manager (will only work if relayer IS the owner)
      console.log('\n   Attempting to add relayer as manager...');
      try {
        const tx = await contract.addManager(wallet.address);
        console.log(`   TX: ${tx.hash}`);
        const receipt = await tx.wait();
        console.log(`   ✅ Relayer added as manager in block ${receipt.blockNumber}`);
      } catch (e) {
        console.log(`   ❌ Failed: ${e.reason || e.message}`);
        console.log('   → You need to call addManager from the wallet that deployed the contract.');
      }
    }
  } catch (e) {
    console.log('Error reading contract:', e.message);
  }

  // 4. Test a worker address lookup
  const crypto = require('crypto');
  const secret = process.env.WALLET_DERIVATION_SECRET || 'swaraj-id-whoami-civic-2026';
  const seed = crypto.createHmac('sha256', secret).update('+919876543210').digest('hex');
  const workerWallet = new ethers.Wallet('0x' + seed);
  
  console.log(`\nTest Worker (phone +919876543210):`);
  console.log(`  Derived Address: ${workerWallet.address}`);
  
  try {
    const profile = await contract.getWorkerProfile(workerWallet.address);
    console.log(`  Registered: ${profile.isRegistered}`);
    console.log(`  Swaraj Score: ${Number(profile.swarajScore)}`);
    console.log(`  Jobs Completed: ${Number(profile.jobsCompleted)}`);
    console.log(`  Grievances: ${Number(profile.grievanceCount)}`);
    console.log(`  Segment: ${profile.segment}`);
  } catch (e) {
    console.log(`  Profile fetch error: ${e.message}`);
  }

  console.log('\n--- Etherscan Link ---');
  console.log(`https://sepolia.etherscan.io/address/${CONTRACT}`);
}

main().catch(console.error);
