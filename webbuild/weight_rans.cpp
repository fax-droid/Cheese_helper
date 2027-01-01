// Lossless entropy coding of signed 8-bit neural-network weights.
// Usage: weight_rans columns < matrix.i8 > matrix.wr
// Each matrix is row-major. The decoder only reconstructs tensor data.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif

using Byte = uint8_t;
using Bytes = std::vector<Byte>;
using U32 = uint32_t;
constexpr U32 Scale = 12, Total = 1u << Scale, Lower = 1u << 23;
struct Symbol { U32 count = 0, freq = 0, start = 0; };
using Table = std::array<Symbol,256>;

static void put(Bytes& out, U32 x, int n) {
    for (int i = 0; i < n; ++i) { out.push_back(Byte(x)); x >>= 8; }
}

// Group similar mean squares. Equal energies always share a class. A tied
// population of blank rows therefore uses one deterministic zero distribution.
struct Classes {
    Bytes id;
    U32 count = 1;
    Classes(const std::vector<uint64_t>& energy, U32 limit) : id(energy.size()) {
        if (limit == 1) return;
        auto sorted = energy;
        std::sort(sorted.begin(), sorted.end());
        std::vector<uint64_t> cuts;
        for (U32 i = 1; i < limit; ++i) {
            uint64_t cut = sorted[(sorted.size()*i)/limit];
            if (cut > sorted.front() && (cuts.empty() || cuts.back() < cut))
                cuts.push_back(cut);
        }
        count = U32(cuts.size()+1);
        for (size_t i = 0; i < energy.size(); ++i)
            id[i] = Byte(std::upper_bound(cuts.begin(), cuts.end(), energy[i]) - cuts.begin());
    }
};

static double normalize(Table& table) {
    U32 samples = 0, active = 0, used = 0;
    for (const auto& s : table) {
        samples += s.count;
        active += s.count != 0;
    }
    // Class refinement can empty one bucket. Keep a valid one-symbol
    // table for that unused context without weakening the decoder checks.
    if (!samples) { table[0].freq = Total; return 40; }
    for (auto& s : table) if (s.count) {
        s.freq = std::max<U32>(1, U32((uint64_t(s.count)*Total + samples/2) / samples));
        used += s.freq;
    }
    // Allocate the remaining slots by marginal log-loss.
    while (used != Total) {
        const int d = used < Total ? 1 : -1;
        double best = -1e100;
        Symbol* choice = nullptr;
        for (auto& s : table) if (s.freq && int(s.freq)+d > 0) {
            double gain = s.count * std::log1p(double(d)/s.freq);
            if (gain > best) { best = gain; choice = &s; }
        }
        choice->freq = U32(int(choice->freq)+d);
        used = U32(int(used)+d);
    }
    U32 prefix = 0;
    double bits = 16.0 + active*24.0;
    for (auto& s : table) if (s.count) {
        s.start = prefix;
        prefix += s.freq;
        bits += s.count * (Scale - std::log2(double(s.freq)));
    }
    return bits;
}

int main(int argc, char** argv) {
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    if (argc != 2) return 2;
    const auto width = std::strtoul(argv[1], nullptr, 10);
    if (!width || width > 65536) return 2;
    const U32 cols = U32(width);
    Bytes input;
    std::array<Byte,65536> buf;
    while (size_t n = std::fread(buf.data(), 1, buf.size(), stdin)) {
        if (input.size()+n > (1u<<27)) return 3;
        input.insert(input.end(), buf.begin(), buf.begin()+n);
    }
    if (std::ferror(stdin) || input.empty() || input.size()%cols) return 3;
    const U32 rows = U32(input.size()/cols);
    std::vector<uint64_t> rowEnergy(rows), colEnergy(cols);
    for (U32 r = 0; r < rows; ++r) for (U32 j = 0; j < cols; ++j) {
        int x = input[r*cols+j];
        if (x >= 128) x -= 256;
        rowEnergy[r] += x*x;
        colEnergy[j] += x*x;
    }
    // Estimate actual encoded length including table and class metadata.
    double best = 1e100;
    std::vector<Table> model;
    Classes R(rowEnergy,1), C(colEnergy,1);
    const int trials[][2] = {{1,1},{1,16},{8,1},{4,4},{8,8},{16,8},{1,8},{16,1},{2,16},{4,16},{8,16},{16,4}};
    for (auto& trial : trials) {
        Classes a(rowEnergy,trial[0]), b(colEnergy,trial[1]);
        std::vector<Table> hist(a.count * b.count);
        for (U32 r = 0; r < rows; ++r) {
            auto* table = hist.data() + a.id[r]*b.count;
            for (U32 j = 0; j < cols; ++j)
                ++table[b.id[j]][input[r*cols+j]].count;
        }
        double bits = 8.0*((a.count > 1 ? rows : 0)+(b.count > 1 ? cols : 0));
        for (auto& table : hist) bits += normalize(table);
        if (bits < best) {
            best = bits;
            R = a; C = b;
            model.swap(hist);
        }
    }

    // Refine the chosen row classes by the actual conditional symbol costs.
    // These passes run at build time only, retaining the best coded length.
    for (int pass=0;pass<2 && R.count>1;++pass) {
        auto updated=R;
        std::vector<std::array<float,256>> cost(model.size());
        for (size_t t=0;t<model.size();++t) {
            double count=64;
            for (auto& s:model[t]) count+=s.count;
            for (U32 j=0;j<256;++j)
                cost[t][j]=float(std::log2(count/(model[t][j].count+.25)));
        }
        std::vector<Table> hist(model.size());
        for (U32 r=0;r<rows;++r) {
            float low=1e30f;
            for (U32 k=0;k<R.count;++k){
                float score=0;
                for(U32 j=0;j<cols;++j)
                    score+=cost[k*C.count+C.id[j]][input[r*cols+j]];
                if(score<low){low=score;updated.id[r]=Byte(k);}
            }
            auto* table=hist.data()+updated.id[r]*C.count;
            for(U32 j=0;j<cols;++j)++table[C.id[j]][input[r*cols+j]].count;
        }
        double bits=8.0*(rows+(C.count>1?cols:0));
        for(auto& t:hist)bits+=normalize(t);
        if(bits>=best)break;
        best=bits; R=updated; model.swap(hist);
    }

    Bytes header = {'W','R','0','1'};
    put(header, U32(input.size()), 4);
    put(header, cols, 4);
    put(header, R.count, 1);
    put(header, C.count, 1);
    if (R.count > 1) header.insert(header.end(), R.id.begin(), R.id.end());
    if (C.count > 1) header.insert(header.end(), C.id.begin(), C.id.end());
    for (const auto& t : model) {
        U32 active = 0;
        for (const auto& s : t) active += s.freq != 0;
        put(header, active, 2);
        for (U32 i = 0; i < 256; ++i) if (t[i].freq) {
            put(header, i, 1);
            put(header, t[i].freq, 2);
        }
    }
    // Four independent states share one backwards byte stream.
    U32 states[4] = {Lower,Lower,Lower,Lower};
    Bytes payload;
    payload.reserve(size_t(best/8)+128);
    for (U32 r = rows; r-- > 0;) {
        const auto* table = model.data() + R.id[r]*C.count;
        for (U32 j = cols; j-- > 0;) {
            const Symbol& s = table[C.id[j]][input[r*cols+j]];
            U32& x = states[j&3];
            const U32 threshold = ((Lower >> Scale) << 8)*s.freq;
            while (x >= threshold) { payload.push_back(Byte(x)); x >>= 8; }
            x = ((x/s.freq) << Scale) + (x%s.freq) + s.start;
        }
    }
    for (auto x : states) put(header, x, 4);
    std::reverse(payload.begin(), payload.end());
    if (std::fwrite(header.data(),1,header.size(),stdout) != header.size() ||
        std::fwrite(payload.data(),1,payload.size(),stdout) != payload.size()) return 4;
    return std::fflush(stdout) != 0;
}
