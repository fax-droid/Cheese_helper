from fit_games import estimate, expected, levels, display, clip
from math import isclose

for rating in [1320,1550,1800,2050,2300,2600,2900,3190]:
    pairs=[(e,expected(rating,e)) for e in range(1320,3191,70)]
    assert isclose(estimate(pairs),rating,abs_tol=1e-5)
    assert estimate(pairs,-1.644854)<rating<estimate(pairs,1.644854)
for p,flag in [(0,-1),(1,1)]:
    sample=[(2000,p)]*12
    assert display(estimate(sample))[1]==flag
    assert estimate(sample,-1.644854)<estimate(sample,1.644854)
sample=[(2000,.5)]*24
assert clip(estimate(sample))>1999.999
assert estimate(sample,1.644854)>estimate(sample*2,1.644854)
assert display(estimate(sample))==[2000,0]
assert display(3189)==[3190,0] and display(3191)==[3190,1]
a=levels([[(1800,.5)],[(2100,.5)],[(1900,.5)],[(2500,.5)]],True)
assert [round(x) for x in a]==[1800,2000,2000,2500]
assert [round(x) for x in levels([[(2300,.5)],[(1800,.5)]],False)]==[2300,1800]
print('PASS score inversion, complete wins/losses, 90% ranges and adjacent pooling')
