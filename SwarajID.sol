// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title SwarajID
 * @dev Smart Contract for Self-Sovereign Identity & Reputation Score for Informal Workers.
 * Features:
 * - Worker Registration (Wallet-based ID)
 * - Swaraj Score (Reputation)
 * - Job & Grievance Stats
 * - Wage & Skill Proofs (Hash anchoring)
 * - Authorized Operator Access (Relayer for gasless txs)
 */
contract SwarajID {

    // --- Data Structures ---

    struct WorkerProfile {
        bool isRegistered;
        uint256 swarajScore;       // 0 to 1000
        uint256 jobsCompleted;
        uint256 grievanceCount;
        uint256 lastUpdated;
        string segment;           // e.g., "construction", "domestic"
    }

    struct WageProof {
        bytes32 docHash;          // Hash of the wage slip / audio log
        uint256 amount;
        uint256 timestamp;
        string employerId;
    }

    struct SkillCert {
        bytes32 certHash;         // Hash of skill certificate
        string skillName;         // e.g., "Masonry L1"
        uint256 issuedAt;
        string issuer;
    }

    // --- State Variables ---

    address public owner;
    
    // Mapping: Wallet Address -> Worker Profile
    mapping(address => WorkerProfile) public workers;
    
    // Mapping: Wallet Address -> Array of Wage Proofs
    mapping(address => WageProof[]) public wageHistory;
    
    // Mapping: Wallet Address -> Array of Skill Certificates
    mapping(address => SkillCert[]) public skillPortfolio;

    // Authorized relayers who can sign on behalf of workers (for gasless flow)
    mapping(address => bool) public managers;

    // --- Events ---

    event WorkerRegistered(address indexed workerAddr, string segment);
    event ScoreUpdated(address indexed workerAddr, uint256 newScore);
    event JobLogged(address indexed workerAddr, uint256 totalJobs);
    event GrievanceFiled(address indexed workerAddr, uint256 totalGrievances);
    event WageProofAnchored(address indexed workerAddr, bytes32 indexed docHash, uint256 amount);
    event SkillVerified(address indexed workerAddr, string skillName);

    // --- Modifiers ---

    modifier onlyOwner() {
        require(msg.sender == owner, "Not Authorized: Owner only");
        _;
    }

    modifier onlyManager() {
        require(managers[msg.sender] || msg.sender == owner, "Not Authorized: Manager only");
        _;
    }

    // --- Constructor ---

    constructor() {
        owner = msg.sender;
        managers[msg.sender] = true; // Owner is also a manager
    }

    // --- Admin Functions ---

    function addManager(address _manager) external onlyOwner {
        managers[_manager] = true;
    }

    function removeManager(address _manager) external onlyOwner {
        managers[_manager] = false;
    }

    // --- Core Worker Functions ---

    /**
     * @dev Register a new worker.
     * Can be called by the worker directly OR by a relayer manager.
     */
    function registerWorker(address _workerAddr, string memory _segment) external onlyManager {
        require(!workers[_workerAddr].isRegistered, "Worker already registered");
        
        workers[_workerAddr] = WorkerProfile({
            isRegistered: true,
            swarajScore: 500, // Default starting score
            jobsCompleted: 0,
            grievanceCount: 0,
            lastUpdated: block.timestamp,
            segment: _segment
        });

        emit WorkerRegistered(_workerAddr, _segment);
    }

    /**
     * @dev Update Swaraj Score based on performance or behaviour.
     */
    function updateScore(address _workerAddr, uint256 _newScore) external onlyManager {
        require(workers[_workerAddr].isRegistered, "Worker not found");
        require(_newScore <= 1000, "Score cannot exceed 1000");

        workers[_workerAddr].swarajScore = _newScore;
        workers[_workerAddr].lastUpdated = block.timestamp;

        emit ScoreUpdated(_workerAddr, _newScore);
    }

    /**
     * @dev Increment job count when a gig is finished.
     */
    function logJobCompletion(address _workerAddr) external onlyManager {
        require(workers[_workerAddr].isRegistered, "Worker not found");
        
        workers[_workerAddr].jobsCompleted++;
        // Bonus: Slight score bump for job completion? (Logic can be in backend too)
        
        emit JobLogged(_workerAddr, workers[_workerAddr].jobsCompleted);
    }

    /**
     * @dev Generate a secure record of wage payment (Proof of Work/Pay).
     * Anchors the hash of the off-chain receipt/audio.
     */
    function anchorWageProof(
        address _workerAddr,
        bytes32 _docHash,
        uint256 _amount,
        string memory _employerId
    ) external onlyManager {
        require(workers[_workerAddr].isRegistered, "Worker not found");

        wageHistory[_workerAddr].push(WageProof({
            docHash: _docHash,
            amount: _amount,
            timestamp: block.timestamp,
            employerId: _employerId
        }));

        emit WageProofAnchored(_workerAddr, _docHash, _amount);
    }

    /**
     * @dev Record a new grievance filed by the worker.
     * Does NOT lower score typically; just tracks history.
     */
    function fileGrievance(address _workerAddr) external onlyManager {
        require(workers[_workerAddr].isRegistered, "Worker not found");

        workers[_workerAddr].grievanceCount++;
        emit GrievanceFiled(_workerAddr, workers[_workerAddr].grievanceCount);
    }

    /**
     * @dev Issue a verifiable skill certificate.
     */
    function issueSkillCert(
        address _workerAddr,
        string memory _skillName,
        bytes32 _certHash,
        string memory _issuer
    ) external onlyManager {
        require(workers[_workerAddr].isRegistered, "Worker not found");

        skillPortfolio[_workerAddr].push(SkillCert({
            certHash: _certHash,
            skillName: _skillName,
            issuedAt: block.timestamp,
            issuer: _issuer
        }));

        emit SkillVerified(_workerAddr, _skillName);
    }

    // --- View Functions ---

    function getWorkerProfile(address _workerAddr) external view returns (WorkerProfile memory) {
        return workers[_workerAddr];
    }

    function getWageHistoryCount(address _workerAddr) external view returns (uint256) {
        return wageHistory[_workerAddr].length;
    }

    function getSkillCount(address _workerAddr) external view returns (uint256) {
        return skillPortfolio[_workerAddr].length;
    }
}
